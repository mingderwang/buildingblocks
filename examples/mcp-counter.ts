/**
 * Counter MCP server built ONLY from the SDK's public surface
 * (`../src/index.ts`).
 *
 *   node examples/mcp-counter.ts
 *   fx mcp add counter -- node examples/mcp-counter.ts
 *
 * Tools: `snapshot` reads the count, `act` sends one key
 * ("+"/up, "-"/down, "0" resets).
 */
import {
  createBlockSession,
  createRegistry,
  serveMcp,
  type InteractiveBlock,
} from "../src/index.ts";

interface Counter {
  readonly count: number;
}

const counterBlock: InteractiveBlock<Counter> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [
    `Count: ${s.count}`,
    "act keys: +/up add, -/down subtract, 0 resets",
  ],
  reduce: (state, input) => {
    if (input.key === "+" || input.key === "up") {
      return { count: state.count + 1 };
    }
    if (input.key === "-" || input.key === "down") {
      return { count: state.count - 1 };
    }
    if (input.key === "0") return { count: 0 };
    return state;
  },
};

if (import.meta.main) {
  const registry = createRegistry();
  await registry.register(counterBlock);
  await serveMcp(createBlockSession(registry), { name: "mcp-counter" });
}
