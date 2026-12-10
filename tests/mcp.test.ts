import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import type { BlockDef } from "../src/blocks/types.ts";
import { createRegistry } from "../src/blocks/registry.ts";
import type { InteractiveBlock } from "../src/blocks/interactive.ts";
import { serveMcp } from "../src/mcp/server.ts";
import { createBlockSession } from "../src/mcp/session.ts";

interface Counter {
  readonly count: number;
}

const counter: InteractiveBlock<Counter> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`],
  reduce: (state, input) =>
    input.key === "+" ? { count: state.count + 1 } : state,
};

const secret: BlockDef<string> = {
  name: "token",
  initialState: "abc",
  toLines: (s) => [s],
  visibility: "secret",
};

const plain: BlockDef<number> = {
  name: "plain",
  initialState: 0,
  toLines: (s) => [`n=${s}`],
};

const setup = async (opts?: { denyCounter?: boolean }) => {
  const registry = createRegistry();
  await registry.register(counter);
  await registry.register(secret);
  await registry.register(plain);
  const session = createBlockSession(registry, {
    policy: opts?.denyCounter === true ? { denyRefs: ["counter"] } : {},
  });
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  let out = "";
  stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString("utf8");
  });
  const done = serveMcp(session, { name: "test", stdin, stdout });
  const send = (message: unknown): void => {
    stdin.write(`${typeof message === "string" ? message : JSON.stringify(message)}\n`);
  };
  const finish = async (): Promise<Record<string, unknown>[]> => {
    stdin.end();
    await done;
    return out
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  };
  return { send, finish };
};

const call = (id: number, method: string, params?: unknown) => ({
  jsonrpc: "2.0",
  id,
  method,
  ...(params === undefined ? {} : { params }),
});

describe("mcp server", () => {
  test("initialize negotiates the client version, falls back otherwise", async () => {
    const { send, finish } = await setup();
    send(
      call(1, "initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "t", version: "1" },
      }),
    );
    send(
      call(2, "initialize", {
        protocolVersion: "1999-01-01",
        capabilities: {},
        clientInfo: { name: "t", version: "1" },
      }),
    );
    const [r1, r2] = await finish();
    expect((r1?.["result"] as { protocolVersion: string }).protocolVersion).toBe("2024-11-05");
    expect((r2?.["result"] as { protocolVersion: string }).protocolVersion).toBe("2025-11-25");
  });

  test("ping answers, unknown methods and bad JSON error, notifications stay silent", async () => {
    const { send, finish } = await setup();
    send(call(1, "ping"));
    send(call(2, "nope"));
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send("this is not json");
    const responses = await finish();
    expect(responses.length).toBe(3);
    expect(responses[0]).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect(
      (responses[1]?.["error"] as { code: number }).code,
    ).toBe(-32601);
    expect(
      (responses[2]?.["error"] as { code: number }).code,
    ).toBe(-32700);
  });

  test("tools/list exposes snapshot and act with schemas", async () => {
    const { send, finish } = await setup();
    send(call(1, "tools/list"));
    const [r] = await finish();
    const tools = (r?.["result"] as { tools: { name: string }[] }).tools;
    expect(tools.map((t) => t.name).sort()).toEqual(["act", "snapshot"]);
  });

  test("snapshot reads lines, secrets stay redacted", async () => {
    const { send, finish } = await setup();
    send(call(1, "tools/call", { name: "snapshot", arguments: { block: "counter" } }));
    send(call(2, "tools/call", { name: "snapshot", arguments: { block: "token" } }));
    const [r1, r2] = await finish();
    const text = (r: Record<string, unknown> | undefined): string =>
      ((r?.["result"] as { content: { text: string }[] }).content[0]?.text ?? "");
    expect(text(r1)).toContain("Count: 0");
    expect(text(r2)).toContain("[redacted]");
    expect(text(r2)).not.toContain("abc");
  });

  test("act reduces state across calls; failures come back as isError", async () => {
    const { send, finish } = await setup({ denyCounter: false });
    send(call(1, "tools/call", { name: "act", arguments: { block: "counter", input: { key: "+" } } }));
    send(call(2, "tools/call", { name: "snapshot", arguments: { block: "counter" } }));
    send(call(3, "tools/call", { name: "act", arguments: { block: "missing", input: { key: "+" } } }));
    send(call(4, "tools/call", { name: "act", arguments: { block: "plain", input: { key: "+" } } }));
    const [r1, r2, r3, r4] = await finish();
    expect(
      ((r1?.["result"] as { structuredContent: { changed: boolean } }).structuredContent.changed),
    ).toBe(true);
    expect(
      ((r2?.["result"] as { content: { text: string }[] }).content[0]?.text ?? ""),
    ).toContain("Count: 1");
    expect((r3?.["result"] as { isError: boolean }).isError).toBe(true);
    expect((r4?.["result"] as { isError: boolean }).isError).toBe(true);
  });

  test("denied act comes back as isError, state untouched", async () => {
    const { send, finish } = await setup({ denyCounter: true });
    send(call(1, "tools/call", { name: "act", arguments: { block: "counter", input: { key: "+" } } }));
    send(call(2, "tools/call", { name: "snapshot", arguments: { block: "counter" } }));
    const [r1, r2] = await finish();
    expect((r1?.["result"] as { isError: boolean }).isError).toBe(true);
    expect(
      ((r2?.["result"] as { content: { text: string }[] }).content[0]?.text ?? ""),
    ).toContain("Count: 0");
  });
});
