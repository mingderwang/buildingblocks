import { describe, expect, test } from "bun:test";
import { AgentVisibility, type BlockDef } from "../src/blocks/types.ts";
import { AgentDeniedError, allowStep, mcpAddCommand, redactLines } from "../src/agents/wrap.ts";

const linesBlock: BlockDef<{ n: number }> = {
  name: "demo",
  initialState: { n: 1 },
  toLines: (s) => [`n=${s.n}`, "second 🧪 line", ""],
};

describe("wrap", () => {
  test("toLines is deterministic, handles empty/unicode", () => {
    expect(linesBlock.toLines({ n: 1 })).toEqual(linesBlock.toLines({ n: 1 }));
    expect(linesBlock.toLines({ n: 1 })[1]).toContain("🧪");
    expect(linesBlock.toLines({ n: 0 })[0]).toBe("n=0");
  });

  test("secret redacts, hidden omits", () => {
    const secret: BlockDef<unknown> = {
      name: "s",
      initialState: 0,
      toLines: () => ["token abc"],
      visibility: AgentVisibility.Secret,
    };
    expect(redactLines(secret, 0)).toEqual(["[redacted]"]);
    const hidden: BlockDef<unknown> = {
      name: "h",
      initialState: 0,
      toLines: () => ["token abc"],
      visibility: AgentVisibility.Hidden,
    };
    expect(redactLines(hidden, 0)).toEqual([]);
  });

  test("allowStep denies denied refs and non-allowlisted refs", async () => {
    await allowStep({ allowRefs: ["Search"] }, { ref: "Search", action: "type" });
    await expect(
      allowStep({ denyRefs: ["dialog"] }, { ref: "dialog", action: "click" }),
    ).rejects.toBeInstanceOf(AgentDeniedError);
    await expect(
      allowStep({ allowRefs: ["Search"] }, { ref: "Other", action: "type" }),
    ).rejects.toBeInstanceOf(AgentDeniedError);
  });

  test("mcp command shape", () => {
    expect(mcpAddCommand("counter", "dist/apps/counter")).toBe(
      "fx mcp add counter -- dist/apps/counter mcp",
    );
  });
});
