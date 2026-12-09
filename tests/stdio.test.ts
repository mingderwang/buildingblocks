import { describe, expect, test } from "bun:test";
import { framesFromChunks } from "../src/replay/cast.ts";
import {
  parseStdioCast,
  serializeStdioCast,
} from "../src/replay/stdio.ts";

const stdio = {
  version: 1 as const,
  title: "demo",
  command: ["bash"],
  chunks: [
    { stream: "stdout" as const, data: "hi\n", atMs: 100 },
    { stream: "stdin" as const, data: "q", atMs: 200 },
  ],
  finalLines: ["[out] hi", "[in] q…"],
};

describe("stdio casts", () => {
  test("serialize/parse round-trips and validates", () => {
    expect(parseStdioCast(serializeStdioCast(stdio))).toEqual(stdio);
    expect(() => parseStdioCast(`{"version":2,"frames":[]}`)).toThrow();
    expect(() => parseStdioCast(`{"version":1}`)).toThrow();
    expect(() => parseStdioCast("nope")).toThrow();
  });

  test("framesFromChunks folds chunks with their timing", () => {
    const cast = framesFromChunks(stdio.title, stdio.chunks);
    expect(cast.version).toBe(2);
    expect(cast.title).toBe("demo");
    expect(cast.frames.map((f) => f.atMs)).toEqual([0, 100, 200]);
    expect(cast.frames.map((f) => f.lines)).toEqual([
      [],
      ["[out] hi"],
      ["[out] hi", "[in] q…"],
    ]);
  });
});
