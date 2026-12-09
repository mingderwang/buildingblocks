/**
 * asciinema-like record/playback for deterministic blocks.
 *
 * A cast is snapshots of `toLines(state)` with timestamps — no terminal
 * needed to record, and playback is just printing frames on schedule.
 * Format is asciinema-*inspired* (header + timed frames), not byte-compatible
 * with the asciinema file spec: our frames are plain line arrays, not
 * terminal escape streams.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { BlockDef } from "../blocks/types.ts";

export interface CastFrame {
  readonly atMs: number;
  readonly lines: readonly string[];
}

export interface CastFile {
  readonly version: 2;
  readonly width: number;
  readonly height: number;
  readonly title: string;
  readonly frames: readonly CastFrame[];
}

export interface CastStep<S> {
  readonly atMs: number;
  readonly update: (state: S) => S;
}

/**
 * Run a scripted list of state updates against a block and capture one frame
 * per step (plus the initial frame at t=0). Steps must be time-ordered.
 */
export const recordCast = <S>(
  block: BlockDef<S>,
  title: string,
  steps: readonly CastStep<S>[],
): CastFile => {
  const frames: CastFrame[] = [
    { atMs: 0, lines: block.toLines(block.initialState) },
  ];
  let state = block.initialState;
  for (const step of steps) {
    state = step.update(state);
    frames.push({ atMs: step.atMs, lines: block.toLines(state) });
  }
  const width = Math.max(
    1,
    ...frames.flatMap((f) => f.lines.map((l) => [...l].length)),
  );
  const height = Math.max(1, ...frames.map((f) => f.lines.length));
  return { version: 2, width, height, title, frames };
};

export const serializeCast = (cast: CastFile): string =>
  JSON.stringify(cast, null, 2);

export const parseCast = (json: string): CastFile => {
  const parsed: unknown = JSON.parse(json);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { version?: unknown }).version !== 2 ||
    !Array.isArray((parsed as { frames?: unknown }).frames)
  ) {
    throw new Error("not a v2 cast file");
  }
  return parsed as CastFile;
};

export const writeCastFile = async (
  path: string,
  cast: CastFile,
): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, serializeCast(cast), "utf8");
};

export const readCastFile = async (path: string): Promise<CastFile> =>
  parseCast(await readFile(path, "utf8"));

export interface PlayOptions {
  /** Playback speed multiplier. Defaults to 1 (real time). */
  readonly speed?: number;
  /** Defaults to clearing the screen and printing the frame. */
  readonly onFrame?: (lines: readonly string[], index: number) => void;
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Play frames honoring their recorded timing. Resolves after the last frame;
 * Ctrl+C terminates (default SIGINT) since playback holds no handlers.
 */
export const playCast = async (
  cast: CastFile,
  opts?: PlayOptions,
): Promise<void> => {
  const speed = opts?.speed ?? 1;
  const onFrame =
    opts?.onFrame ??
    ((lines: readonly string[]) => {
      process.stdout.write(`\u001b[2J\u001b[H${lines.join("\n")}\n`);
    });
  let prevAtMs = 0;
  for (const [index, frame] of cast.frames.entries()) {
    await sleep(Math.max(0, (frame.atMs - prevAtMs) / speed));
    prevAtMs = frame.atMs;
    onFrame(frame.lines, index);
  }
};
