/**
 * Real terminal-session recording: timed stdin/stdout byte streams in an
 * asciinema v2-compatible layout (header line + `[timeSec, "o"|"i", data]`
 * lines). Unlike `cast.ts` (scripted block states), this captures ANY child
 * process — a shell, a TUI app, anything on stdio.
 *
 * Pure helpers live here (testable with no terminal). Process spawning and
 * raw-mode key handling live in `examples/termcast.ts`.
 */
import {
  mkdir,
  readdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import type { TermChunk, TermStream } from "../blocks/term.ts";
import { parseStdioCast } from "./stdio.ts";

export type TermEventType = "o" | "i";

export interface TermEvent {
  /** Seconds since recording start, like asciinema v2. */
  readonly atSec: number;
  readonly type: TermEventType;
  readonly data: string;
}

export interface TermHeader {
  readonly version: 2;
  readonly width: number;
  readonly height: number;
  readonly timestamp: number;
  readonly title: string;
  readonly env: Record<string, string>;
}

export interface TermCast {
  readonly header: TermHeader;
  readonly events: readonly TermEvent[];
}

export const CAST_DIR = "dist/casts";

/** Strip control bytes so a title can be embedded in an OSC sequence safely. */
export const safeTitle = (text: string): string =>
  text.replace(/[\u0000-\u001f\u007f]/g, "");

const ESC_CODE = 27;
const CTRL_C_CODE = 3;

/**
 * Playback stop classifier. Terminal replies to replayed queries (CPR,
 * DA, XTGETTCAP/DCS, OSC color answers) all arrive on stdin starting
 * with ESC — those must never stop playback. A lone ESC byte is treated
 * as the Escape key; anything without ESC (or anything with Ctrl+C) is
 * a real keypress.
 */
export const isPlaybackStopKey = (chunk: Buffer | string): boolean => {
  const text = typeof chunk === "string" ? chunk : chunk.toString("utf8");
  const esc = String.fromCharCode(ESC_CODE);
  if (text.includes(String.fromCharCode(CTRL_C_CODE))) return true;
  if (text === esc) return true;
  if (text.includes(esc)) return false;
  return text.length > 0;
};

/** Default stop hotkey: Ctrl+Q (0x11) — arrives intact in raw mode. */
export const STOP_KEY = "\x11";

export const isStopKey = (chunk: Buffer | string): boolean =>
  (typeof chunk === "string" ? chunk : chunk.toString("utf8")).includes(
    STOP_KEY,
  );

/** `dist/casts/session-YYYYMMDDTHHMMSS.cast` */
export const defaultRecordPath = (now: Date = new Date()): string => {
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .slice(0, 15);
  return join(CAST_DIR, `session-${stamp}.cast`);
};

export interface CastFileInfo {
  readonly path: string;
  readonly mtimeMs: number;
}

/** Newest-first pick over an injected listing (pure; fs lives in caller). */
export const pickNewest = (
  files: readonly CastFileInfo[],
): string | undefined => {
  let best: CastFileInfo | undefined;
  for (const f of files) {
    if (best === undefined || f.mtimeMs > best.mtimeMs) best = f;
  }
  return best?.path;
};

export const listCasts = async (dir: string = CAST_DIR): Promise<string[]> => {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const infos: CastFileInfo[] = [];
  for (const name of names) {
    if (!name.endsWith(".cast")) continue;
    const full = join(dir, name);
    try {
      const st = await stat(full);
      infos.push({ path: full, mtimeMs: st.mtimeMs });
    } catch {
      // Vanished mid-listing — skip.
    }
  }
  return infos
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .map((i) => i.path);
};

/** Written while a recording is live; the PID lets readers verify liveness. */
export interface RecordingStatus {
  readonly pid: number;
  readonly path: string;
  readonly startedAt: string;
  readonly command: string;
}

export const statusFilePath = (dir: string = CAST_DIR): string =>
  join(dir, ".recording.json");

export const writeStatusFile = async (
  status: RecordingStatus,
  dir: string = CAST_DIR,
): Promise<void> => {
  await mkdir(dir, { recursive: true });
  await writeFile(statusFilePath(dir), JSON.stringify(status), "utf8");
};

export const readStatusFile = async (
  dir: string = CAST_DIR,
): Promise<RecordingStatus | undefined> => {
  try {
    const raw = await readFile(statusFilePath(dir), "utf8");
    const parsed = JSON.parse(raw) as Partial<RecordingStatus>;
    if (typeof parsed.pid !== "number" || typeof parsed.path !== "string") {
      return undefined;
    }
    return parsed as RecordingStatus;
  } catch {
    return undefined;
  }
};

export const clearStatusFile = async (
  dir: string = CAST_DIR,
): Promise<void> => {
  try {
    await unlink(statusFilePath(dir));
  } catch {
    // Already gone — nothing to clear.
  }
};

/** True when the PID exists (EPERM still means alive, just not ours). */
export const isPidAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (cause: unknown) {
    return (cause as { code?: unknown }).code === "EPERM";
  }
};

export interface StatusQuery {
  readonly active: boolean;
  readonly status?: RecordingStatus;
  readonly stale: boolean;
}

/** stdin chunks become "i" events; stdout/stderr both become "o" events. */
export const termStreamToEventType = (stream: TermStream): TermEventType =>
  stream === "stdin" ? "i" : "o";

export const chunkToEvent = (
  chunk: TermChunk,
  startMs: number,
): TermEvent => ({
  atSec: (chunk.atMs - startMs) / 1000,
  type: termStreamToEventType(chunk.stream),
  data: chunk.data,
});

export const eventToChunk = (
  event: TermEvent,
  startMs: number,
): TermChunk => ({
  stream: event.type === "i" ? "stdin" : "stdout",
  data: event.data,
  atMs: startMs + event.atSec * 1000,
});

export interface LoadedCast {
  readonly cast: TermCast;
  /** True when the source was v1 stdio chunks rather than v2 frames. */
  readonly fromChunks: boolean;
}

/**
 * One loader for every player: v2 term casts as-is, v1 stdio casts as
 * raw timed events (bytes and timing preserved — the faithful path).
 * Throws when the input is neither.
 */
export const loadPlayableCast = (raw: string): LoadedCast => {
  try {
    return { cast: parseTermCast(raw), fromChunks: false };
  } catch {
    // Not v2 frames — try raw stdio chunks.
  }
  const stdio = parseStdioCast(raw);
  const t0 = stdio.chunks[0]?.atMs ?? 0;
  return {
    cast: {
      header: {
        version: 2,
        width: 0,
        height: 0,
        timestamp: 0,
        title: stdio.title,
        env: {},
      },
      events: stdio.chunks.map((chunk) => chunkToEvent(chunk, t0)),
    },
    fromChunks: true,
  };
};

/** Ground truth that no title overwrite can fake; cleans up dead locks. */
export const queryStatus = async (
  dir: string = CAST_DIR,
): Promise<StatusQuery> => {
  const status = await readStatusFile(dir);
  if (status === undefined) return { active: false, stale: false };
  if (isPidAlive(status.pid)) return { active: true, status, stale: false };
  await clearStatusFile(dir);
  return { active: false, stale: true };
};

export const serializeTermCast = (cast: TermCast): string => {
  const lines = [JSON.stringify(cast.header)];
  for (const e of cast.events) {
    lines.push(JSON.stringify([e.atSec, e.type, e.data]));
  }
  return `${lines.join("\n")}\n`;
};

export const parseTermCast = (text: string): TermCast => {
  const lines = text.split("\n").filter((l) => l !== "");
  const first = lines[0];
  if (first === undefined) throw new Error("empty cast file");
  const header = JSON.parse(first) as Partial<TermHeader>;
  if (typeof header !== "object" || header === null || header.version !== 2) {
    throw new Error("not a v2 termcast file");
  }
  const events: TermEvent[] = lines.slice(1).map((line, i) => {
    const tuple: unknown = JSON.parse(line);
    if (
      !Array.isArray(tuple) ||
      tuple.length !== 3 ||
      typeof tuple[0] !== "number" ||
      (tuple[1] !== "o" && tuple[1] !== "i") ||
      typeof tuple[2] !== "string"
    ) {
      throw new Error(`bad event on line ${i + 2}`);
    }
    return { atSec: tuple[0], type: tuple[1], data: tuple[2] };
  });
  return {
    header: header as TermHeader,
    events,
  };
};

export interface TermPlayOptions {
  readonly speed?: number;
  readonly write?: (data: string) => void;
  /** Checked between events; return true to stop early (key handler). */
  readonly shouldStop?: () => boolean;
}

/** Replay output events on their recorded schedule. Plays "o" only. */
export const playTermCast = async (
  cast: TermCast,
  opts?: TermPlayOptions,
): Promise<void> => {
  const speed = opts?.speed ?? 1;
  const write = opts?.write ?? ((d: string) => process.stdout.write(d));
  let prev = 0;
  for (const e of cast.events) {
    if (opts?.shouldStop?.() === true) return;
    if (e.type !== "o") continue;
    const waitMs = Math.max(0, ((e.atSec - prev) * 1000) / speed);
    prev = e.atSec;
    if (waitMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }
    write(e.data);
  }
};
