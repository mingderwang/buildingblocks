/**
 * Live block session behind the MCP tools. States start at each block's
 * `initialState` and evolve only through typed transitions, so a snapshot
 * always reflects real state — never a guess.
 *
 * - `snapshot()`: every block's `toLines` (+ redaction for secret/hidden).
 * - `act(block, input)`: allow-policy check, then the block's own
 *   `reduce`. Non-interactive blocks fail typed instead of pretending.
 */
import { isInteractiveBlock, type BlockInput } from "../blocks/interactive.ts";
import { allowStep, redactLines } from "../agents/wrap.ts";
import type { AllowPolicy, BlockDef } from "../blocks/types.ts";
import { createRegistry, type BlockRegistry } from "../blocks/registry.ts";
import type { McpActResult, McpSnapshot } from "./server.ts";

export class NotInteractiveBlockError extends Error {
  readonly _tag = "NotInteractiveBlockError";
  constructor(readonly blockName: string) {
    super(blockName);
  }
}

export interface BlockSession {
  readonly snapshot: (
    block: string | undefined,
  ) => Promise<readonly McpSnapshot[]>;
  readonly act: (block: string, input: BlockInput) => Promise<McpActResult>;
}

export const createBlockSession = (
  registry: BlockRegistry = createRegistry(),
  opts?: { readonly policy?: AllowPolicy },
): BlockSession => {
  const states = new Map<string, unknown>();
  const policy = opts?.policy ?? {};

  const live = async (name: string) => {
    const block = await registry.get(name);
    if (!states.has(name)) {
      // Defensive copy: the stored session state must never alias the
      // block's template. State is replace-wholesale and JSON-friendly
      // by convention (it also travels through JSON casts).
      states.set(name, structuredClone(block.initialState));
    }
    return { block, state: states.get(name) };
  };

  return {
    snapshot: async (block: string | undefined) => {
      const names: readonly string[] =
        block === undefined ? await registry.list() : [block];
      const out: McpSnapshot[] = [];
      for (const name of names) {
        const { block: def, state } = await live(name);
        out.push({
          block: name,
          lines: redactLines(def, state),
          state,
        });
      }
      return out;
    },
    act: async (block: string, input: BlockInput) => {
      const { block: def, state } = await live(block);
      if (!isInteractiveBlock(def)) {
        throw new NotInteractiveBlockError(block);
      }
      await allowStep(policy, { ref: block, action: "input", args: [input.key] });
      const next = def.reduce(state as never, input);
      states.set(block, next);
      const before = JSON.stringify(state);
      return {
        changed: before !== JSON.stringify(next),
        lines: redactLines(def, next),
      };
    },
  };
};
