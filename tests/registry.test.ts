import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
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
    await Effect.runPromise(registry.register(block("b")));
    await Effect.runPromise(registry.register(block("a")));
    expect(await Effect.runPromise(registry.list())).toEqual(["a", "b"]);
    const found = await Effect.runPromise(registry.get("a"));
    expect(found.name).toBe("a");
  });

  test("duplicate register fails typed", async () => {
    const registry = createRegistry();
    await Effect.runPromise(registry.register(block("dup")));
    const err = await Effect.runPromise(
      Effect.flip(registry.register(block("dup"))),
    );
    expect(err).toBeInstanceOf(DuplicateBlockError);
  });

  test("unknown get fails typed", async () => {
    const registry = createRegistry();
    const err = await Effect.runPromise(Effect.flip(registry.get("nope")));
    expect(err).toBeInstanceOf(UnknownBlockError);
  });
});
