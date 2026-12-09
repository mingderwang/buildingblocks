/**
 * Generic stdio recorder (block + reducer, no per-app code).
 *
 * Records ANY interactive terminal app by treating stdio as block input:
 * - reducer: `TermBlock.ingest(state, chunk)` (pure)
 * - view:    `block.toLines(state)` (deterministic)
 * - record:  timed stdio chunks + final block state
 * - replay:  re-fold chunks through the same reducer and verify final state
 *
 * Run under Node (node-pty native addon is not Bun-safe):
 *   node examples/stdio-record.ts record -- bash
 *   node examples/stdio-record.ts record dist/casts/my.cast.json -- python3 -i
 *   node examples/stdio-record.ts play dist/casts/my.cast.json
 *
 * Ctrl+Q stops recording (Ctrl+C is forwarded to the app).
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  createLineBuffer,
  TermStream,
  type TermChunk,
  type LineBufferState,
} from "../src/blocks/term.ts";
import { isStopKey, safeTitle } from "../src/replay/termcast.ts";

type Pty = {
  onData: (cb: (data: string) => void) => void;
  onExit: (cb: (e: { exitCode: number }) => void) => void;
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
};

interface StdioCast {
  readonly version: 1;
  readonly title: string;
  readonly command: readonly string[];
  readonly chunks: readonly TermChunk[];
  readonly finalLines: readonly string[];
}

const usage = (): never => {
  process.stderr.write(
    [
      "usage:",
      "  node examples/stdio-record.ts record [outPath] -- <command...>",
      "  node examples/stdio-record.ts record -- <command...>   (default path)",
      "  node examples/stdio-record.ts play [castPath]",
      "",
      "Examples:",
      "  node examples/stdio-record.ts record -- bash",
      "  node examples/stdio-record.ts record -- python3 -i",
      "  node examples/stdio-record.ts play dist/casts/stdio.cast.json",
    ].join("\n") + "\n",
  );
  process.exit(2);
};

const loadPty = async () => {
  try {
    const mod = (await import("node-pty")) as unknown as {
      spawn: (
        file: string,
        args: readonly string[],
        opts: {
          name: string;
          cols: number;
          rows: number;
          cwd: string;
          env: Record<string, string | undefined>;
        },
      ) => Pty;
    };
    return mod.spawn;
  } catch {
    process.stderr.write(
      "node-pty is required: bun add node-pty (then run with node, not bun)\n",
    );
    process.exit(2);
  }
};

const makeBlock = (command: readonly string[]) =>
  createLineBuffer(`stdio:${command[0] ?? "app"}`, { capacity: 200 });

const reduceAll = (
  command: readonly string[],
  chunks: readonly TermChunk[],
): LineBufferState => {
  const block = makeBlock(command);
  let state = block.initialState;
  for (const chunk of chunks) state = block.ingest(state, chunk);
  return state;
};

const record = async (outPath: string, cmd: readonly string[]): Promise<void> => {
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true) {
    process.stderr.write("record needs an interactive terminal\n");
    process.exit(2);
  }

  const command = cmd.length > 0 ? [...cmd] : [process.env["SHELL"] ?? "/bin/bash"];
  const spawnPty = await loadPty();
  const block = makeBlock(command);
  let state = block.initialState;
  const startedAt = Date.now();
  const chunks: TermChunk[] = [];

  const pty = spawnPty(command[0] ?? "/bin/bash", command.slice(1), {
    name: process.env["TERM"] ?? "xterm-256color",
    cols: process.stdout.columns ?? 80,
    rows: process.stdout.rows ?? 24,
    cwd: process.cwd(),
    env: process.env,
  });

  const reduce = (chunk: TermChunk): void => {
    chunks.push(chunk);
    state = block.ingest(state, chunk); // generic reducer, no app-specific code
  };

  let finished = false;
  const finish = async (exitCode: number): Promise<void> => {
    if (finished) return;
    finished = true;
    try {
      pty.kill();
    } catch {
      // already exited
    }

    // Drain late terminal capability responses (e.g. DA/DECRQSS/OSC color replies)
    // before leaving raw mode, otherwise cooked-mode echo leaks them as junk.
    if (process.stdin.isTTY) {
      process.stdin.removeAllListeners("data");
      process.stdin.on("data", () => {
        // discard late terminal responses
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 150));
      process.stdin.removeAllListeners("data");
      process.stdin.setRawMode(false);
    }
    process.stdin.pause();

    const cast: StdioCast = {
      version: 1,
      title: safeTitle(command.join(" ")),
      command,
      chunks,
      finalLines: block.toLines(state),
    };
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(cast, null, 2), "utf8");

    // reset common terminal modes the app may have enabled (mouse, bracketed paste, alt screen)
    process.stdout.write("\x1b[?25h\x1b[0m\x1b[?1000l\x1b[?1002l\x1b[?1006l\x1b[?2004l\x1b[?1049l");
    process.stdout.write(`\n[stdio-record] saved ${chunks.length} chunks -> ${outPath}\n`);
    process.stdout.write("[stdio-record] final block state (from reducer):\n");
    for (const line of block.toLines(state)) process.stdout.write(`  ${line}\n`);
    process.exit(exitCode);
  };

  // stdout/stderr from the app -> block reducer + passthrough to real terminal
  pty.onData((data) => {
    process.stdout.write(data);
    reduce({ stream: TermStream.Stdout, data, atMs: Date.now() - startedAt });
  });

  pty.onExit(({ exitCode }) => {
    void finish(exitCode);
  });

  process.stdout.on("resize", () => {
    pty.resize(process.stdout.columns ?? 80, process.stdout.rows ?? 24);
  });

  // stdin from user -> forwarded to app + recorded as block input
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on("data", (data: Buffer) => {
    if (finished) return;
    if (isStopKey(data)) {
      void finish(0);
      return;
    }
    const text = data.toString("utf8");
    pty.write(text);
    reduce({ stream: TermStream.Stdin, data: text, atMs: Date.now() - startedAt });
  });

  const onSignal = (): void => {
    void finish(0);
  };
  process.once("SIGTERM", onSignal);
  process.once("SIGINT", () => {
    // Ctrl+C is forwarded to the app as input (raw mode); SIGINT only if delivered externally.
    void finish(130);
  });
};

const play = async (castPath: string): Promise<void> => {
  const raw = await readFile(castPath, "utf8");
  const cast = JSON.parse(raw) as StdioCast;
  const block = makeBlock(cast.command);
  const finalState = reduceAll(cast.command, cast.chunks);
  const finalLines = block.toLines(finalState);
  const same = JSON.stringify(finalLines) === JSON.stringify(cast.finalLines);

  console.log(same ? "replay verified: deterministic ✓" : "replay MISMATCH ✗");
  console.log(`title: ${cast.title}`);
  console.log(`command: ${cast.command.join(" ")}`);
  console.log(`chunks: ${cast.chunks.length}`);
  console.log("final block lines (reduced):");
  for (const line of finalLines) console.log(`  ${line}`);

  if (!same) process.exit(1);
};

const parseRecordArgs = (
  rest: readonly string[],
): { outPath: string; cmd: string[] } => {
  const sep = rest.indexOf("--");
  if (sep === -1) {
    // no command given: record default shell, optional outPath
    return { outPath: rest[0] ?? `dist/casts/stdio-${Date.now()}.cast.json`, cmd: [] };
  }
  const before = rest.slice(0, sep);
  const cmd = rest.slice(sep + 1);
  const outPath =
    before[0] !== undefined && before[0] !== ""
      ? before[0]
      : `dist/casts/stdio-${Date.now()}.cast.json`;
  return { outPath, cmd };
};

if (import.meta.main) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "record") {
    const { outPath, cmd } = parseRecordArgs(rest);
    await record(outPath, cmd);
  } else if (mode === "play") {
    await play(rest[0] ?? usage());
  } else {
    usage();
  }
}
