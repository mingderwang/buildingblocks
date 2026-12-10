/**
 * Generic recorder demo: the app defines a block + reducer once, and
 * recording/playback/determinism-check come free from `src/replay/session.ts`.
 *
 *   bun examples/interactive.ts record [outPath]
 *   bun examples/interactive.ts play [castPath] [speed]
 *
 * Keys: + / up adds, - / down subtracts, q or Ctrl+C ends recording.
 * Needs a TTY for record; play works anywhere.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  decodeKeys,
  type BlockInput,
  type InteractiveBlock,
} from "../src/blocks/interactive.ts";
import {
  driveSession,
  parseActionCast,
  renderActionFrames,
  serializeActionCast,
  verifyReplay,
  type ActionCastFile,
} from "../src/replay/session.ts";

interface CounterState {
  readonly count: number;
}

export const counterBlock: InteractiveBlock<CounterState> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [
    `Count: ${s.count}`,
    "Press + or - (arrows work too). q quits.",
  ],
  reduce: (state, input) => {
    if (input.key === "+" || input.key === "up") {
      return { count: state.count + 1 };
    }
    if (input.key === "-" || input.key === "down") {
      return { count: state.count - 1 };
    }
    return state;
  },
};

const DEFAULT_CAST = "dist/casts/counter.action.json";

const draw = (lines: readonly string[]): void => {
  process.stdout.write(`\u001b[2J\u001b[H${lines.join("\n")}\n`);
};

async function* stdinKeys(): AsyncGenerator<BlockInput> {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  try {
    for await (const chunk of process.stdin) {
      for (const input of decodeKeys(chunk as Buffer)) {
        yield input;
        if (input.key === "q" || input.key === "ctrl+c") return;
      }
    }
  } finally {
    process.stdin.setRawMode(false);
    process.stdin.pause();
  }
}

const record = async (outPath: string): Promise<void> => {
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true) {
    process.stderr.write("record needs an interactive terminal\n");
    process.exitCode = 2;
    return;
  }
  draw(counterBlock.toLines(counterBlock.initialState));
  const { finalState, inputs } = await driveSession(counterBlock, stdinKeys(), {
    onFrame: (frame) => draw(frame.lines),
  });
  const cast: ActionCastFile = {
    version: 1,
    block: counterBlock.name,
    finalState,
    inputs,
  };
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, serializeActionCast(cast), "utf8");
  process.stdout.write(`\nrecorded ${inputs.length} inputs -> ${outPath}\n`);
};

const play = async (castPath: string, speed: number): Promise<void> => {
  let raw: string;
  try {
    raw = await readFile(castPath, "utf8");
  } catch {
    process.stderr.write(`cast not found: ${castPath}\n`);
    process.exitCode = 2;
    return;
  }
  const cast = parseActionCast(raw);
  if (cast.block !== counterBlock.name) {
    process.stderr.write(
      `cast is for block "${cast.block}", this player runs "${counterBlock.name}"\n`,
    );
    process.exitCode = 2;
    return;
  }
  const verdict = verifyReplay(counterBlock, {
    finalState: cast.finalState as CounterState,
    inputs: cast.inputs,
  });
  process.stdout.write(
    verdict.ok
      ? "replay verified: deterministic ✓\n"
      : "replay MISMATCH: block is not deterministic ✗\n",
  );
  if (!verdict.ok) {
    process.exitCode = 1;
    return;
  }
  const frames = renderActionFrames(counterBlock, cast.inputs);
  let prev = 0;
  for (const frame of frames) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, Math.max(0, (frame.atMs - prev) / speed));
    });
    prev = frame.atMs;
    draw(frame.lines);
  }
  process.stdout.write("\n[end of replay]\n");
};

if (import.meta.main) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "record") {
    await record(rest[0] ?? DEFAULT_CAST);
  } else if (mode === "play") {
    const [castPath, speedArg] = rest;
    const speed = speedArg === undefined ? 1 : Number(speedArg);
    if (Number.isNaN(speed) || speed <= 0) {
      process.stderr.write("speed must be a positive number\n");
      process.exitCode = 2;
    } else {
      await play(castPath ?? DEFAULT_CAST, speed);
    }
  } else {
    process.stderr.write(
      "usage:\n  interactive.ts record [outPath]\n  interactive.ts play [castPath] [speed]\n",
    );
    process.exitCode = 2;
  }
}
