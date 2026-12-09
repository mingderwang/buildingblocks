import { describe, expect, test } from "bun:test";
import { deployBlock } from "../src/deploy/deploy.ts";
import type { BlockDef } from "../src/blocks/types.ts";

const block: BlockDef<{ count: number }> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`],
};

describe("deploy", () => {
  test("plan contains runnable, mcp, and native commands", () => {
    const plan = deployBlock(block, { entry: "examples/counter.ts" });
    expect(plan.runCommand).toBe("node examples/counter.ts");
    expect(plan.binary).toBe("dist/apps/counter");
    expect(plan.mcpCommand).toBe("fx mcp add counter -- dist/apps/counter mcp");
    expect(plan.nativeBuildCommand).toBe("npx scriptc build examples/counter.ts -o dist/apps/counter");
  });
});
