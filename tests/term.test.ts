import { describe, expect, test } from "bun:test";
import {
  createLineBuffer,
  isTermBlock,
  TermStream,
} from "../src/blocks/term.ts";
import { chunkToEvent, eventToChunk } from "../src/replay/termcast.ts";
import type { BlockDef } from "../src/blocks/types.ts";

describe("term blocks", () => {
  test("ingest splits lines and carries partials across chunks", () => {
    const block = createLineBuffer("demo");
    let state = block.initialState;
    state = block.ingest(state, {
      stream: TermStream.Stdout,
      data: "hello\nwor",
      atMs: 100,
    });
    state = block.ingest(state, {
      stream: TermStream.Stdout,
      data: "ld\n",
      atMs: 200,
    });
    expect(state.lines).toEqual([
      { stream: "stdout", text: "hello" },
      { stream: "stdout", text: "world" },
    ]);
    expect(state.partial).toEqual({ stdout: "" });
  });

  test("capacity keeps only the newest lines", () => {
    const block = createLineBuffer("demo", { capacity: 2 });
    let state = block.initialState;
    state = block.ingest(state, {
      stream: TermStream.Stdout,
      data: "a\nb\nc\n",
      atMs: 0,
    });
    expect(state.lines.map((l) => l.text)).toEqual(["b", "c"]);
  });

  test("chunks from unlisted sources pass through", () => {
    const block = createLineBuffer("demo", { sources: [TermStream.Stdout] });
    const state = block.ingest(block.initialState, {
      stream: TermStream.Stderr,
      data: "nope\n",
      atMs: 0,
    });
    expect(state.lines).toEqual([]);
  });

  test("toLines prefixes streams and shows live partials", () => {
    const block = createLineBuffer("demo");
    let state = block.ingest(block.initialState, {
      stream: TermStream.Stderr,
      data: "boom\npartial",
      atMs: 0,
    });
    state = block.ingest(state, {
      stream: TermStream.Stdin,
      data: "q",
      atMs: 10,
    });
    expect(block.toLines(state)).toEqual([
      "[err] boom",
      "[err] partial…",
      "[in] q…",
    ]);
  });

  test("isTermBlock distinguishes term blocks from plain blocks", () => {
    const plain: BlockDef<unknown> = {
      name: "plain",
      initialState: 0,
      toLines: () => [],
    };
    expect(isTermBlock(createLineBuffer("demo"))).toBe(true);
    expect(isTermBlock(plain)).toBe(false);
  });

  test("cast converters round-trip; stderr collapses into output", () => {
    const startMs = 1000;
    for (const stream of [TermStream.Stdin, TermStream.Stdout] as const) {
      const chunk = { stream, data: "x\n", atMs: 1500 };
      expect(eventToChunk(chunkToEvent(chunk, startMs), startMs)).toEqual(
        chunk,
      );
    }
    // Casts only carry "i"/"o": stderr is recorded as output and
    // comes back as stdout. Timing and bytes survive; the stderr
    // label does not.
    const err = { stream: TermStream.Stderr, data: "x\n", atMs: 1500 };
    expect(chunkToEvent(err, startMs).type).toBe("o");
    expect(eventToChunk(chunkToEvent(err, startMs), startMs)).toEqual({
      stream: TermStream.Stdout,
      data: "x\n",
      atMs: 1500,
    });
  });
});
