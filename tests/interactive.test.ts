import { describe, expect, test } from "bun:test";
import {
  decodeKeys,
  isInteractiveBlock,
  type BlockInput,
  type InteractiveBlock,
} from "../src/blocks/interactive.ts";
import {
  driveSession,
  parseActionCast,
  renderActionFrames,
  replaySession,
  serializeActionCast,
  verifyReplay,
} from "../src/replay/session.ts";
import type { BlockDef } from "../src/blocks/types.ts";

interface Counter {
  readonly count: number;
}

const counter: InteractiveBlock<Counter> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`],
  reduce: (state, input) =>
    input.key === "+"
      ? { count: state.count + 1 }
      : input.key === "-"
        ? { count: state.count - 1 }
        : state,
};

const esc = String.fromCharCode(27);

describe("interactive blocks", () => {
  test("isInteractiveBlock narrows on reduce", () => {
    const plain: BlockDef<unknown> = {
      name: "plain",
      initialState: 0,
      toLines: () => [],
    };
    expect(isInteractiveBlock(counter)).toBe(true);
    expect(isInteractiveBlock(plain)).toBe(false);
  });

  test("decodeKeys handles printables, enter, backspace, arrows, controls", () => {
    expect(decodeKeys(Buffer.from("ab"))).toEqual([{ key: "a" }, { key: "b" }]);
    expect(decodeKeys(Buffer.from("\r"))).toEqual([{ key: "enter" }]);
    expect(decodeKeys(Buffer.from(String.fromCharCode(127)))).toEqual([
      { key: "backspace" },
    ]);
    expect(decodeKeys(Buffer.from(`${esc}[A`))).toEqual([{ key: "up" }]);
    expect(decodeKeys(Buffer.from(`${esc}[D`))).toEqual([{ key: "left" }]);
    expect(decodeKeys(Buffer.from(String.fromCharCode(3)))).toEqual([
      { key: "ctrl+c" },
    ]);
    expect(decodeKeys(Buffer.from(`${esc}X`))).toEqual([
      { key: "escape" },
      { key: "X" },
    ]);
    expect(decodeKeys(Buffer.from(esc))).toEqual([{ key: "escape" }]);
  });

  test("replaySession folds the log; verifyReplay proves determinism", () => {
    const inputs = [{ key: "+" }, { key: "+" }, { key: "-" }, { key: "x" }];
    expect(replaySession(counter, inputs)).toEqual({ count: 1 });
    const ok = verifyReplay(counter, {
      finalState: { count: 1 },
      inputs: inputs.map((input, i) => ({ atMs: i * 10, input })),
    });
    expect(ok).toEqual({ ok: true, finalState: { count: 1 } });
    const tampered = verifyReplay(counter, {
      finalState: { count: 99 },
      inputs: inputs.map((input, i) => ({ atMs: i * 10, input })),
    });
    expect(tampered.ok).toBe(false);
  });

  test("action cast serializes and validates", () => {
    const cast = {
      version: 1 as const,
      block: "counter",
      finalState: { count: 2 },
      inputs: [{ atMs: 5, input: { key: "+" } }],
    };
    expect(parseActionCast(serializeActionCast(cast))).toEqual(cast);
    expect(() => parseActionCast(`{"version":2}`)).toThrow();
  });

  test("driveSession logs timed inputs and renders frames", async () => {
    async function* source(): AsyncGenerator<BlockInput> {
      yield { key: "+" };
      yield { key: "+" };
      yield { key: "-" };
    }
    const seen: string[][] = [];
    const result = await driveSession(counter, source(), {
      onFrame: (frame) => {
        seen.push([...frame.lines]);
      },
    });
    expect(result.finalState).toEqual({ count: 1 });
    expect(result.inputs.map((e) => e.input)).toEqual([
      { key: "+" },
      { key: "+" },
      { key: "-" },
    ]);
    expect(result.inputs[0]?.atMs ?? -1).toBeGreaterThanOrEqual(0);
    expect(seen).toEqual([["Count: 1"], ["Count: 2"], ["Count: 1"]]);
  });

  test("renderActionFrames carries timing and renders", () => {
    const frames = renderActionFrames(counter, [
      { atMs: 100, input: { key: "+" } },
      { atMs: 250, input: { key: "+" } },
    ]);
    expect(frames.map((f) => f.atMs)).toEqual([0, 100, 250]);
    expect(frames.map((f) => f.lines)).toEqual([
      ["Count: 0"],
      ["Count: 1"],
      ["Count: 2"],
    ]);
  });
});
