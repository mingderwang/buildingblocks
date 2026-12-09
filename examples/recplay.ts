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
import { readFile } from "node:fs/promises";
import type { BlockDef } from "../src/blocks/types.ts";
import {
  framesFromChunks,
  playCast,
  recordCast,
  writeCastFile,
  type CastFile,
} from "../src/replay/cast.ts";
import { loadPlayableCast } from "../src/replay/termcast.ts";
import { parseStdioCast } from "../src/replay/stdio.ts";
import { visibleText } from "../src/blocks/term.ts";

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

/** Accept v2 frame casts and v1 stdio-chunk casts interchangeably. */
const loadCast = async (
  castPath: string,
): Promise<{ cast: CastFile; fromChunks: boolean } | undefined> => {
  let raw: string;
  try {
    raw = await readFile(castPath, "utf8");
  } catch {
    return undefined;
  }
  try {
    const { cast, fromChunks } = loadPlayableCast(raw);
    if (!fromChunks) {
      // v2 term cast: one sanitized frame per output event.
      const frames = cast.events
        .filter((e) => e.type === "o")
        .map((e) => ({
          atMs: e.atSec * 1000,
          lines: e.data.split("\n").map(visibleText),
        }));
      const width = Math.max(
        1,
        ...frames.flatMap((f) => f.lines.map((l) => [...l].length)),
      );
      return {
        cast: {
          version: 2 as const,
          width,
          height: Math.max(1, ...frames.map((f) => f.lines.length)),
          title: cast.header.title,
          frames,
        },
        fromChunks,
      };
    }
    const stdio = parseStdioCast(raw);
    return { cast: framesFromChunks(stdio.title, stdio.chunks), fromChunks };
  } catch {
    return undefined;
  }
};

const play = async (castPath: string, speed: number): Promise<void> => {
  const loaded = await loadCast(castPath);
  if (loaded === undefined) {
    process.stderr.write(
      `not a playable cast file (need v2 frames or v1 stdio chunks): ${castPath}\n`,
    );
    process.exitCode = 2;
    return;
  }
  if (loaded.fromChunks) {
    process.stderr.write(
      `note: line-rendered view — for terminal-faithful replay run: termcast play ${castPath}\n`,
    );
  }
  const { cast } = loaded;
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
