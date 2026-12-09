import { describe, expect, test } from "bun:test";
import {
  createLineBuffer,
  isTermBlock,
  TermStream,
  visibleText,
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

  test("visibleText strips escape soup, controls, and caps length", () => {
    const esc = String.fromCharCode(27);
    const bel = String.fromCharCode(7);
    expect(
      visibleText(
        `${esc}[2;2R${esc}[3;1R${esc}]11;rgb:0000/0000/0000${bel}` +
          `${esc}P1+r6B75=323536${esc}\\hello ${esc}[38;5;1mworld${esc}[0m`,
      ),
    ).toBe("hello world");
    expect(visibleText("hi\r")).toBe("hi");
    expect(visibleText("a" + String.fromCharCode(7) + "b")).toBe("ab");
    const long = visibleText("A".repeat(500));
    expect(long.length).toBeLessThanOrEqual(161);
    expect(long.endsWith("…")).toBe(true);
  });

  test("toLines renders sanitized text, state keeps raw bytes", () => {
    const block = createLineBuffer("demo");
    const esc = String.fromCharCode(27);
    const raw = `${esc}[31mred${esc}[0m`;
    const state = block.ingest(block.initialState, {
      stream: TermStream.Stdout,
      data: `${raw}\n`,
      atMs: 0,
    });
    expect(state.lines).toEqual([{ stream: "stdout", text: raw }]);
    expect(block.toLines(state)).toEqual(["[out] red"]);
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
