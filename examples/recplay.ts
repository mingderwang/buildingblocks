/**
 * asciinema-like record/playback example. No `tui` import: runs under Bun
 * (or Node) with zero TUI dependencies.
 *
 *   bun examples/recplay.ts record [outPath]
 *   bun examples/recplay.ts play [castPath] [speed]
 *
 * Playback reprints frames on the recorded schedule until the last frame;
 * Ctrl+C stops it anytime.
 */
import type { BlockDef } from "../src/blocks/types.ts";
import {
  playCast,
  readCastFile,
  recordCast,
  writeCastFile,
} from "../src/replay/cast.ts";

interface CounterState {
  readonly count: number;
}

const counterBlock: BlockDef<CounterState> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`, "scripted: + + - (q to quit in live app)"],
};

const DEFAULT_CAST = "dist/casts/counter.cast.json";

const record = async (outPath: string): Promise<void> => {
  const cast = recordCast(
    counterBlock,
    "counter demo (+ + -)",
    [
      { atMs: 800, update: (s) => ({ count: s.count + 1 }) },
      { atMs: 1600, update: (s) => ({ count: s.count + 1 }) },
      { atMs: 2600, update: (s) => ({ count: s.count - 1 }) },
    ],
  );
  await writeCastFile(outPath, cast);
  process.stdout.write(`recorded ${cast.frames.length} frames -> ${outPath}\n`);
};

const play = async (castPath: string, speed: number): Promise<void> => {
  const cast = await readCastFile(castPath);
  process.stdout.write(`playing "${cast.title}" at ${speed}x (Ctrl+C stops)\n`);
  await playCast(cast, { speed });
};

if (import.meta.main) {
  const [mode, arg, speedArg] = process.argv.slice(2);
  if (mode === "record") {
    await record(arg ?? DEFAULT_CAST);
  } else if (mode === "play") {
    const speed = speedArg === undefined ? 1 : Number(speedArg);
    if (Number.isNaN(speed) || speed <= 0) {
      process.stderr.write("speed must be a positive number\n");
      process.exitCode = 2;
    } else {
      await play(arg ?? DEFAULT_CAST, speed);
    }
  } else {
    process.stderr.write(
      "usage: recplay.ts record [outPath] | recplay.ts play [castPath] [speed]\n",
    );
    process.exitCode = 2;
  }
}
