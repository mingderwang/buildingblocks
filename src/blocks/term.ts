/**
 * Term blocks: terminal I/O as a first-class block data source.
 *
 * A `TermBlock` is a `BlockDef` that declares which stdio streams it consumes
 * (`sources`) and how a raw chunk folds into state (`ingest`, pure). Runtime
 * bindings (pty, child process, or a cast replay) feed `TermChunk`s in;
 * everything else — render, registry, deploy — works like any other block.
 */
import type { BlockDef } from "./types.ts";

/** Terminal stdio stream identifiers. */
export const TermStream = {
  Stdin: "stdin",
  Stdout: "stdout",
  Stderr: "stderr",
} as const;

/** Union of supported terminal stream identifiers. */
export type TermStream = (typeof TermStream)[keyof typeof TermStream];

/** A timestamped stdio chunk fed into a term block reducer. */
export interface TermChunk {
  readonly stream: TermStream;
  readonly data: string;
  readonly atMs: number;
}

/** A block that can ingest terminal stdio chunks as input. */
export interface TermBlock<S> extends BlockDef<S> {
  /** Which streams `ingest` accepts; chunks from others pass through. */
  readonly sources: readonly TermStream[];
  /** Pure reducer: folds one stdio chunk into the next block state. */
  readonly ingest: (state: S, chunk: TermChunk) => S;
}

/** Type guard for blocks that implement the `TermBlock` ingest contract. */
export const isTermBlock = <S>(
  block: BlockDef<S>,
): block is TermBlock<S> => {
  const candidate = block as Partial<TermBlock<S>>;
  return (
    typeof candidate.ingest === "function" &&
    Array.isArray(candidate.sources)
  );
};

/** A completed terminal line captured from a specific stream. */
export interface TermLine {
  readonly stream: TermStream;
  readonly text: string;
}

/** Render budget per line: states keep raw bytes, screens do not. */
export const MAX_LINE_GLYPHS = 160;

const ANSI_PATTERN = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\x5c)|\x1bP.*?\x1b\x5c|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[@-Z\x5c-_]|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/gs;

/**
 * Display form of a captured line: escape sequences and control bytes
 * stripped, trailing whitespace trimmed, overlong lines truncated.
 * Raw bytes stay in state/casts untouched — this only affects `toLines`.
 */
export const visibleText = (text: string): string => {
  const clean = text.replace(ANSI_PATTERN, "").trimEnd();
  const glyphs = Array.from(clean);
  return glyphs.length > MAX_LINE_GLYPHS
    ? `${glyphs.slice(0, MAX_LINE_GLYPHS - 1).join("")}…`
    : clean;
};

/** State for `createLineBuffer`: completed lines plus in-progress partials. */
export interface LineBufferState {
  readonly lines: readonly TermLine[];
  readonly partial: Partial<Record<TermStream, string>>;
}

const shortStream = (stream: TermStream): string =>
  stream === TermStream.Stdin
    ? "in"
    : stream === TermStream.Stdout
      ? "out"
      : "err";

/** Options for `createLineBuffer`. */
export interface LineBufferOptions {
  /** Max number of completed lines to retain (default: 200). */
  readonly capacity?: number;
  /** Streams to ingest/render (default: stdout, stderr, stdin). */
  readonly sources?: readonly TermStream[];
}

/**
 * Creates a term block that buffers the last N complete lines per stream.
 * Useful as a generic reducer/view for arbitrary stdio sessions.
 */
export const createLineBuffer = (
  name: string,
  opts?: LineBufferOptions,
): TermBlock<LineBufferState> => {
  const capacity = opts?.capacity ?? 200;
  const sources = opts?.sources ?? [
    TermStream.Stdout,
    TermStream.Stderr,
    TermStream.Stdin,
  ];
  return {
    name,
    initialState: { lines: [], partial: {} },
    sources,
    ingest: (state, chunk) => {
      if (!sources.includes(chunk.stream)) return state;
      const carried = state.partial[chunk.stream] ?? "";
      const parts = (carried + chunk.data).split("\n");
      const complete = parts.slice(0, -1);
      const rest = parts[parts.length - 1] ?? "";
      const lines = [
        ...state.lines,
        ...complete.map(
          (text): TermLine => ({ stream: chunk.stream, text }),
        ),
      ];
      return {
        lines:
          lines.length > capacity
            ? lines.slice(lines.length - capacity)
            : lines,
        partial: { ...state.partial, [chunk.stream]: rest },
      };
    },
    toLines: (state) => {
      const done = state.lines.map(
        (line) => `[${shortStream(line.stream)}] ${visibleText(line.text)}`,
      );
      const live = sources.flatMap((stream) => {
        const pending = state.partial[stream] ?? "";
        return pending === ""
          ? []
          : [`[${shortStream(stream)}] ${visibleText(pending)}…`];
      });
      return [...done, ...live];
    },
  };
};
