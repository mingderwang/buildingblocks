import { describe, expect, test } from "bun:test";
import {
  parseCast,
  playCast,
  recordCast,
  serializeCast,
} from "../src/replay/cast.ts";
import type { BlockDef } from "../src/blocks/types.ts";

const block: BlockDef<{ n: number }> = {
  name: "demo",
  initialState: { n: 0 },
  toLines: (s) => [`n=${s.n}`],
};

describe("cast", () => {
  test("record starts at t=0 and captures every step", () => {
    const cast = recordCast(block, "demo", [
      { atMs: 100, update: (s) => ({ n: s.n + 1 }) },
      { atMs: 250, update: (s) => ({ n: s.n + 1 }) },
    ]);
    expect(cast.version).toBe(2);
    expect(cast.frames.map((f) => f.atMs)).toEqual([0, 100, 250]);
    expect(cast.frames.map((f) => f.lines)).toEqual([
      ["n=0"],
      ["n=1"],
      ["n=2"],
    ]);
    expect(cast.height).toBe(1);
  });

  test("serialize/parse round-trips", () => {
    const cast = recordCast(block, "demo", [
      { atMs: 50, update: (s) => ({ n: s.n + 5 }) },
    ]);
    expect(parseCast(serializeCast(cast))).toEqual(cast);
  });

  test("parse rejects non-cast input", () => {
    expect(() => parseCast(`{"version":1,"frames":[]}`)).toThrow();
    expect(() => parseCast(`not json`)).toThrow();
  });

  test("play emits frames in order", async () => {
    const cast = recordCast(block, "demo", [
      { atMs: 5, update: (s) => ({ n: s.n + 1 }) },
      { atMs: 10, update: (s) => ({ n: s.n + 1 }) },
    ]);
    const seen: string[][] = [];
    await playCast(cast, {
      speed: 100,
      onFrame: (lines) => {
        seen.push([...lines]);
      },
    });
    expect(seen).toEqual([["n=0"], ["n=1"], ["n=2"]]);
  });
});
