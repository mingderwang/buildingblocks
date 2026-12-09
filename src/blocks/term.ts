/**
 * Term blocks: terminal I/O as a first-class block data source.
 *
 * A `TermBlock` is a `BlockDef` that declares which stdio streams it consumes
 * (`sources`) and how a raw chunk folds into state (`ingest`, pure). Runtime
 * bindings (pty, child process, or a cast replay) feed `TermChunk`s in;
 * everything else — render, registry, deploy — works like any other block.
 */
import type { BlockDef } from "./types.ts";

export const TermStream = {
  Stdin: "stdin",
  Stdout: "stdout",
  Stderr: "stderr",
} as const;

export type TermStream = (typeof TermStream)[keyof typeof TermStream];

export interface TermChunk {
  readonly stream: TermStream;
  readonly data: string;
  readonly atMs: number;
}

export interface TermBlock<S> extends BlockDef<S> {
  /** Which streams `ingest` accepts; chunks from others pass through. */
  readonly sources: readonly TermStream[];
  readonly ingest: (state: S, chunk: TermChunk) => S;
}

export const isTermBlock = <S>(
  block: BlockDef<S>,
): block is TermBlock<S> => {
  const candidate = block as Partial<TermBlock<S>>;
  return (
    typeof candidate.ingest === "function" &&
    Array.isArray(candidate.sources)
  );
};

export interface TermLine {
  readonly stream: TermStream;
  readonly text: string;
}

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

export interface LineBufferOptions {
  readonly capacity?: number;
  readonly sources?: readonly TermStream[];
}

/** Keeps the last N complete lines across the given streams, plus live partials. */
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
        (line) => `[${shortStream(line.stream)}] ${line.text}`,
      );
      const live = sources.flatMap((stream) => {
        const pending = state.partial[stream] ?? "";
        return pending === "" ? [] : [`[${shortStream(stream)}] ${pending}…`];
      });
      return [...done, ...live];
    },
  };
};
