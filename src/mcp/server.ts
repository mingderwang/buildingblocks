/**
 * SDK-native MCP server over stdio (JSONL JSON-RPC 2.0, one message per
 * line — the same framing every MCP stdio server, including the ones `fx`
 * consumes, speaks). No `tui` dependency: any block app becomes an MCP
 * server by wiring its session into `serveMcp`.
 *
 * Covered: initialize negotiation, notifications/initialized, ping,
 * tools/list, tools/call (snapshot + act), JSON-RPC error codes,
 * batch arrays. Unknown notifications are ignored per spec.
 */
import { createInterface } from "node:readline";
import type { BlockInput } from "../blocks/interactive.ts";

export const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export const LATEST_PROTOCOL_VERSION: string = SUPPORTED_PROTOCOL_VERSIONS[0];

export interface McpSnapshot {
  readonly block: string;
  readonly lines: readonly string[];
  readonly state: unknown;
}

export interface McpActResult {
  readonly changed: boolean;
  readonly lines: readonly string[];
}

export interface McpHandlers {
  readonly snapshot: (
    block: string | undefined,
  ) => Promise<readonly McpSnapshot[]>;
  readonly act: (block: string, input: BlockInput) => Promise<McpActResult>;
}

export interface McpServerOptions {
  readonly name: string;
  readonly version?: string;
  readonly stdin?: NodeJS.ReadableStream;
  readonly stdout?: NodeJS.WritableStream;
}

interface JsonRpcRequest {
  readonly jsonrpc?: unknown;
  readonly id?: unknown;
  readonly method?: unknown;
  readonly params?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const SNAPSHOT_SCHEMA = {
  type: "object",
  properties: {
    block: {
      type: "string",
      description: "Block name. Omit to snapshot every registered block.",
    },
  },
  additionalProperties: false,
} as const;

const ACT_SCHEMA = {
  type: "object",
  properties: {
    block: { type: "string", description: "Block name to act on." },
    input: {
      type: "object",
      properties: { key: { type: "string" } },
      required: ["key"],
      additionalProperties: false,
    },
  },
  required: ["block", "input"],
  additionalProperties: false,
} as const;

const textContent = (text: string) => [{ type: "text", text }];

const toErrorText = (cause: unknown): string => {
  if (cause instanceof Error) {
    const tag = "_tag" in cause ? cause._tag : undefined;
    const label = typeof tag === "string" ? `${tag}: ` : "";
    return `${label}${cause.message === "" ? String(cause) : cause.message}`;
  }
  return String(cause);
};

export const serveMcp = async (
  handlers: McpHandlers,
  opts: McpServerOptions,
): Promise<void> => {
  const input = opts.stdin ?? process.stdin;
  const output = opts.stdout ?? process.stdout;
  const serverInfo = {
    name: opts.name,
    version: opts.version ?? "0.0.0",
  };

  const write = (message: unknown): void => {
    output.write(`${JSON.stringify(message)}\n`);
  };

  const handleOne = async (
    raw: unknown,
  ): Promise<Record<string, unknown> | undefined> => {
    if (!isRecord(raw) || raw["jsonrpc"] !== "2.0" || typeof raw["method"] !== "string") {
      if (isRecord(raw) && !("id" in raw)) return undefined;
      return {
        jsonrpc: "2.0",
        id: isRecord(raw) && "id" in raw ? raw["id"] : null,
        error: { code: -32600, message: "Invalid Request" },
      };
    }
    const id = "id" in raw ? (raw["id"] as unknown) : undefined;
    const method = raw["method"] as string;
    const params = "params" in raw ? raw["params"] : undefined;
    const notified = id === undefined;

    if (method.startsWith("notifications/")) return undefined;

    const fail = (code: number, message: string) => ({
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    });
    const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });

    if (method === "initialize") {
      if (!isRecord(params)) return fail(-32602, "Invalid params");
      const requested =
        typeof params["protocolVersion"] === "string"
          ? params["protocolVersion"]
          : "";
      const negotiated = (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
        ? requested
        : LATEST_PROTOCOL_VERSION;
      return ok({
        protocolVersion: negotiated,
        capabilities: { tools: {} },
        serverInfo,
      });
    }
    if (method === "ping") return ok({});
    if (method === "tools/list") {
      return ok({
        tools: [
          {
            name: "snapshot",
            description:
              "Read a block's current rendered lines and state. Omit block for all blocks.",
            inputSchema: SNAPSHOT_SCHEMA,
          },
          {
            name: "act",
            description:
              "Send one key input to an interactive block and read back the new lines.",
            inputSchema: ACT_SCHEMA,
          },
        ],
      });
    }
    if (method === "tools/call") {
      if (!isRecord(params) || typeof params["name"] !== "string") {
        return fail(-32602, "Invalid params");
      }
      const args = isRecord(params["arguments"]) ? params["arguments"] : {};
      try {
        if (params["name"] === "snapshot") {
          const block =
            typeof args["block"] === "string" ? args["block"] : undefined;
          const snapshots = await handlers.snapshot(block);
          return ok({
            content: textContent(
              snapshots
                .map((s) => [`# ${s.block}`, ...s.lines].join("\n"))
                .join("\n\n"),
            ),
            structuredContent: {
              snapshots: snapshots.map((s) => ({
                block: s.block,
                lines: [...s.lines],
                state: s.state,
              })),
            },
          });
        }
        if (params["name"] === "act") {
          const block = args["block"];
          const input = isRecord(args["input"]) ? args["input"] : undefined;
          if (typeof block !== "string" || typeof input?.["key"] !== "string") {
            return fail(-32602, "Invalid params");
          }
          const result = await handlers.act(block, { key: input["key"] as string });
          return ok({
            content: textContent(result.lines.join("\n")),
            structuredContent: {
              changed: result.changed,
              lines: [...result.lines],
            },
          });
        }
        return fail(-32602, `Unknown tool: ${params["name"]}`);
      } catch (cause: unknown) {
        return ok({
          content: textContent(`Error: ${toErrorText(cause)}`),
          isError: true,
        });
      }
    }
    if (notified) return undefined;
    return fail(-32601, `Method not found: ${method}`);
  };

  const rl = createInterface({ input, crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.trim() === "") continue;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      write({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error" },
      });
      continue;
    }
    if (Array.isArray(message)) {
      const items: readonly unknown[] = message;
      const responses: Record<string, unknown>[] = [];
      for (const item of items) {
        const response = await handleOne(item);
        if (response !== undefined) responses.push(response);
      }
      if (responses.length > 0) write(responses);
      continue;
    }
    const response = await handleOne(message);
    if (response !== undefined) write(response);
  }
};
