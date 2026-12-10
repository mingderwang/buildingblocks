import { describe, expect, test } from "bun:test";
import { createRegistry } from "../src/blocks/registry.ts";
import { DuplicateBlockError, UnknownBlockError } from "../src/blocks/registry.ts";
import type { BlockDef } from "../src/blocks/types.ts";

const block = (name: string): BlockDef<{ n: number }> => ({
  name,
  initialState: { n: 0 },
  toLines: (s) => [`n=${s.n}`],
});

describe("registry", () => {
  test("register, list, get", async () => {
    const registry = createRegistry();
    await registry.register(block("b"));
    await registry.register(block("a"));
    expect(await registry.list()).toEqual(["a", "b"]);
    const found = await registry.get("a");
    expect(found.name).toBe("a");
  });

  test("duplicate register fails typed", async () => {
    const registry = createRegistry();
    await registry.register(block("dup"));
    await expect(registry.register(block("dup"))).rejects.toBeInstanceOf(
      DuplicateBlockError,
    );
  });

  test("unknown get fails typed", async () => {
    const registry = createRegistry();
    await expect(registry.get("nope")).rejects.toBeInstanceOf(UnknownBlockError);
  });
});
