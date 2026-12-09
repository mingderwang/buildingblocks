/**
 * Advanced record/playback: capture ANY stdin/stdout session, not scripts.
 *
 *   bun examples/termcast.ts record [outPath] [-- command args...]
 *   bun examples/termcast.ts play [castPath] [speed]
 *
 * No args: record spawns your `$SHELL` on a pseudo-terminal into a
 * timestamped file under `dist/casts/`; play replays the newest file in
 * `dist/casts/`. Needs the `node-pty` dependency (`bun add node-pty`):
 * a pty gives the child a real tty, so the shell behaves fully
 * interactively and the recorder only taps the byte stream (bypass,
 * never inline blocking).
 *
 * Run record/play under plain `node` (`bun run record`), NOT `bun`:
 * node-pty's native fork fails under the Bun runtime (posix_spawnp).
 * Playback of scripted casts also works under Bun.
 *
 * This example is a real SDK consumer: every chunk flows through a
 * `TermBlock` line buffer (`src/blocks/term.ts`), and the banner counts
 * plus the end-of-play summary are read from block state.
 *
 * Keys: Ctrl+C goes to the child (interrupt the running command as usual).
 * Ctrl+Q ends the recording (child is terminated, cast file is written).
 * Any key stops playback.
 */
import { access, constants, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import {
  createLineBuffer,
  TermStream,
  type TermChunk,
} from "../src/blocks/term.ts";
import {
  chunkToEvent,
  defaultRecordPath,
  isPlaybackStopKey,
  isStopKey,
  listCasts,
  loadPlayableCast,
  playTermCast,
  serializeTermCast,
  type TermCast,
  type TermEvent,
  clearStatusFile,
  queryStatus,
  safeTitle,
  writeStatusFile,
} from "../src/replay/termcast.ts";

/** Re-emit cadence: repairs titles overwritten by shells or apps. */
const TITLE_REFRESH_MS = 5000;

/** Out-of-band status banner: sets the terminal title without touching screen content. */
const setBanner = (text: string): void => {
  process.stdout.write(`\u001b]2;${safeTitle(text)}\u0007`);
};

const usage = (): void => {
  process.stderr.write(
    "usage:\n  termcast.ts record [outPath] [-- command args...]\n  termcast.ts play [castPath] [speed]\n  termcast.ts status\n",
  );
  process.exitCode = 2;
};

interface Pty {
  readonly onData: (cb: (data: string) => void) => void;
  readonly onExit: (cb: () => void) => void;
  readonly write: (data: string) => void;
  readonly resize: (cols: number, rows: number) => void;
  readonly kill: () => void;
}

const record = async (
  outPath: string | undefined,
  cmd: readonly string[],
): Promise<void> => {
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true) {
    process.stderr.write("record needs an interactive terminal\n");
    process.exitCode = 2;
    return;
  }
  let spawnPty: (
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
  try {
    const mod = (await import("node-pty")) as unknown as {
      spawn: typeof spawnPty;
    };
    spawnPty = mod.spawn;
  } catch {
    process.stderr.write("record needs the node-pty package: bun add node-pty\n");
    process.exitCode = 2;
    return;
  }
  const shell = process.env["SHELL"];
  const [command, ...args] =
    cmd.length > 0
      ? cmd
      : [shell !== undefined && shell !== "" ? shell : "/bin/bash"];
  if (command === undefined || command === "") {
    process.stderr.write("no command to run\n");
    process.exitCode = 2;
    return;
  }
  if (command.includes("/")) {
    try {
      await access(command, constants.X_OK);
    } catch {
      process.stderr.write(
        `cannot start "${command}": not found or not executable\n`,
      );
      process.exitCode = 2;
      return;
    }
  }
  const path = outPath ?? defaultRecordPath();
  const startMs = Date.now();
  const events: TermEvent[] = [];
  // The SDK block mirroring this session: every chunk flows through it,
  // so agents can inspect the stream as block state, not raw bytes.
  const monitor = createLineBuffer(`${basename(path)}-monitor`);
  let termState = monitor.initialState;
  const counts = (): string => {
    let out = 0;
    let err = 0;
    let input = 0;
    for (const line of termState.lines) {
      if (line.stream === TermStream.Stdout) out += 1;
      else if (line.stream === TermStream.Stderr) err += 1;
      else input += 1;
    }
    return `${out} out / ${err} err / ${input} in`;
  };
  const banner = (): void => {
    setBanner(`● recording ${basename(path)} — ${counts()} — Ctrl+Q stops`);
  };
  await writeStatusFile({
    pid: process.pid,
    path,
    startedAt: new Date(startMs).toISOString(),
    command,
  });
  banner();
  const bannerTimer = setInterval(banner, TITLE_REFRESH_MS);
  bannerTimer.unref();

  let pty: Pty;
  try {
    pty = spawnPty(command, args, {
      name: process.env["TERM"] ?? "xterm-256color",
      cols: process.stdout.columns ?? 80,
      rows: process.stdout.rows ?? 24,
      cwd: process.cwd(),
      env: process.env,
    });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    process.stderr.write(`cannot start "${command}": ${reason}\n`);
    process.exitCode = 2;
    return;
  }

  let finished = false;
  const finish = async (code: number): Promise<void> => {
    if (finished) return;
    finished = true;
    try {
      pty.kill();
    } catch {
      // Already gone — nothing to stop.
    }
    process.stdin.setRawMode(false);
    process.stdin.pause();
    const cast: TermCast = {
      header: {
        version: 2,
        width: process.stdout.columns ?? 80,
        height: process.stdout.rows ?? 24,
        timestamp: Math.floor(startMs / 1000),
        title: `termcast ${command}`,
        env: {
          SHELL: process.env["SHELL"] ?? "",
          TERM: process.env["TERM"] ?? "",
        },
      },
      events,
    };
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, serializeTermCast(cast), "utf8");
    await clearStatusFile();
    clearInterval(bannerTimer);
    setBanner(`■ recorded ${basename(path)}`);
    process.stdout.write(`\nrecorded ${events.length} events -> ${path}\n`);
    process.stdout.write(String.fromCharCode(7));
    process.exitCode = code;
  };

  pty.onData((data: string) => {
    process.stdout.write(data);
    const chunk: TermChunk = {
      stream: TermStream.Stdout,
      data,
      atMs: Date.now(),
    };
    termState = monitor.ingest(termState, chunk);
    events.push(chunkToEvent(chunk, startMs));
  });
  pty.onExit(() => {
    void finish(0);
  });
  process.stdout.on("resize", () => {
    pty.resize(process.stdout.columns ?? 80, process.stdout.rows ?? 24);
  });

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on("data", (chunk: Buffer) => {
    if (isStopKey(chunk)) {
      void finish(0);
      return;
    }
    const text = chunk.toString("utf8");
    const termChunk: TermChunk = {
      stream: TermStream.Stdin,
      data: text,
      atMs: Date.now(),
    };
    termState = monitor.ingest(termState, termChunk);
    events.push(chunkToEvent(termChunk, startMs));
    pty.write(text);
  });
  banner();
  process.stdout.write(
    `recording ${command} -> ${path} (Ctrl+Q stops, Ctrl+C goes to the shell)\n`,
  );
};

const play = async (
  castPath: string | undefined,
  speed: number,
): Promise<void> => {
  let path = castPath;
  if (path === undefined) {
    const casts = await listCasts();
    const newest = casts[0];
    if (newest === undefined) {
      process.stderr.write("no .cast files in dist/casts\n");
      process.exitCode = 2;
      return;
    }
    path = newest;
  }
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    process.stderr.write(`cast not found: ${path}\n`);
    process.exitCode = 2;
    return;
  }
  let loaded: { cast: TermCast; fromChunks: boolean };
  try {
    loaded = loadPlayableCast(raw);
  } catch {
    process.stderr.write(
      `not a playable cast file (need v2 frames or v1 stdio chunks): ${path}\n`,
    );
    process.exitCode = 2;
    return;
  }
  const cast = loaded.cast;
  const { width, height } = cast.header;
  const cols = process.stdout.columns ?? 80;
  const rows = process.stdout.rows ?? 24;
  if (width > 0 && (cols !== width || rows !== height)) {
    process.stderr.write(
      `note: terminal is ${cols}x${rows} but recording is ${width}x${height} — layout may differ\n`,
    );
  }
  const total = cast.events.filter((e) => e.type === "o").length;
  // Mirror the replay through an SDK block so agents can inspect progress
  // as block state, exactly like a live recording.
  const monitor = createLineBuffer(`${basename(path)}-replay`);
  let termState = monitor.initialState;
  let played = 0;
  const banner = (): void => {
    setBanner(
      `▶ playing ${basename(path)} — ${played}/${total} — key stops`,
    );
  };
  banner();
  const bannerTimer = setInterval(banner, TITLE_REFRESH_MS);
  bannerTimer.unref();
  process.stdout.write(
    `playing "${cast.header.title}" (a keypress stops it; terminal replies are ignored)\n`,
  );
  let stopped = false;
  if (process.stdin.isTTY === true) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    // Terminal replies to replayed queries land on stdin too — only real
    // keypresses stop the replay.
    process.stdin.on("data", (chunk: Buffer) => {
      if (isPlaybackStopKey(chunk)) stopped = true;
    });
  }
  await playTermCast(cast, {
    speed,
    shouldStop: () => stopped,
    write: (data) => {
      played += 1;
      termState = monitor.ingest(termState, {
        stream: TermStream.Stdout,
        data,
        atMs: Date.now(),
      });
      process.stdout.write(data);
    },
  });
  clearInterval(bannerTimer);
  if (process.stdin.isTTY === true) {
    process.stdin.setRawMode(false);
    process.stdin.pause();
  }
  setBanner(`■ played ${basename(path)}`);
  process.stdout.write(
    `\n[end of cast — mirrored ${termState.lines.length} lines]\n`,
  );
};

const status = async (): Promise<void> => {
  const query = await queryStatus();
  if (query.active && query.status !== undefined) {
    process.stdout.write(
      `recording ${query.status.path} (pid ${query.status.pid}, since ${query.status.startedAt})\n`,
    );
  } else if (query.stale) {
    process.stdout.write("no active recording (cleaned up a stale lock)\n");
  } else {
    process.stdout.write("idle — no recording in progress\n");
  }
};

if (import.meta.main) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "record") {
    const sep = rest.indexOf("--");
    const cmd = sep === -1 ? [] : rest.slice(sep + 1);
    const outPath = sep === -1 ? rest[0] : rest[0] === "--" ? undefined : rest[0];
    await record(outPath, cmd);
  } else if (mode === "play") {
    const [castPath, speedArg] = rest;
    const speed = speedArg === undefined ? 1 : Number(speedArg);
    if (Number.isNaN(speed) || speed <= 0) {
      process.stderr.write("speed must be a positive number\n");
      process.exitCode = 2;
    } else {
      await play(castPath, speed);
    }
  } else if (mode === "status") {
    await status();
  } else {
    usage();
  }
}
