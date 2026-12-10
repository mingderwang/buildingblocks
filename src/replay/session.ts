/**
 * One generic recorder/player for every interactive block.
 *
 * The app defines its block + reducer once (`src/blocks/interactive.ts`).
 * Everything here is app-agnostic: `driveSession` folds an async input
 * source into states while capturing a timed action log; `replaySession`
 * and `verifyReplay` re-fold that log to prove determinism; frame
 * rendering reuses the block's own `toLines`, so playback looks exactly
 * like the live session.
 */
import type { BlockInput, InteractiveBlock } from "../blocks/interactive.ts";

/** A recorded input event with timing relative to session start. */
export interface RecordedInput {
  readonly atMs: number;
  readonly input: BlockInput;
}

/** A rendered frame captured during drive or replay. */
export interface SessionFrame<S> {
  readonly atMs: number;
  readonly state: S;
  readonly lines: readonly string[];
}

/** Result of driving a session to completion. */
export interface SessionResult<S> {
  readonly finalState: S;
  readonly inputs: readonly RecordedInput[];
}

/** Options for `driveSession`. */
export interface DriveOptions<S> {
  /** Called after each reduced input with the rendered frame. */
  readonly onFrame?: (frame: SessionFrame<S>) => void;
  /** Start timestamp (ms) used for relative frame timing. Defaults to `Date.now()`. */
  readonly startMs?: number;
}

/** Fold a live input source: each input reduces, renders, and is logged. */
export const driveSession = async <S>(
  block: InteractiveBlock<S>,
  source: AsyncIterable<BlockInput>,
  opts?: DriveOptions<S>,
): Promise<SessionResult<S>> => {
  const t0 = opts?.startMs ?? Date.now();
  let state = block.initialState;
  const inputs: RecordedInput[] = [];
  for await (const input of source) {
    state = block.reduce(state, input);
    const atMs = Date.now() - t0;
    inputs.push({ atMs, input });
    opts?.onFrame?.({ atMs, state, lines: block.toLines(state) });
  }
  return { finalState: state, inputs };
};

/** Pure re-fold of an action log — the determinism oracle. */
export const replaySession = <S>(
  block: InteractiveBlock<S>,
  inputs: readonly BlockInput[],
): S => inputs.reduce((state, input) => block.reduce(state, input), block.initialState);

/** Determinism check result from replaying a recorded action log. */
export interface ReplayVerdict<S> {
  readonly ok: boolean;
  readonly finalState: S;
}

/** Replays the log through the same block and compares final states. */
export const verifyReplay = <S>(
  block: InteractiveBlock<S>,
  logged: { readonly finalState: S; readonly inputs: readonly RecordedInput[] },
): ReplayVerdict<S> => {
  // Takes the recorded entries at their own type: converting them to a
  // narrower layout would copy under scriptc while Node would alias
  // (SC6001). Timing rides along and is ignored by the fold.
  const finalState = replaySession(
    block,
    logged.inputs.map((entry) => entry.input),
  );
  return {
    ok: JSON.stringify(finalState) === JSON.stringify(logged.finalState),
    finalState,
  };
};

/** Serialized action-log cast for interactive block sessions (v1). */
export interface ActionCastFile {
  readonly version: 1;
  readonly block: string;
  readonly finalState: unknown;
  readonly inputs: readonly RecordedInput[];
}

/** Serializes an action cast to JSON. */
export const serializeActionCast = (cast: ActionCastFile): string =>
  JSON.stringify(cast, null, 2);

/** Parses and validates a v1 action cast JSON string. */
export const parseActionCast = (json: string): ActionCastFile => {
  const parsed: unknown = JSON.parse(json);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { version?: unknown }).version !== 1 ||
    typeof (parsed as { block?: unknown }).block !== "string" ||
    !Array.isArray((parsed as { inputs?: unknown }).inputs)
  ) {
    throw new Error("not a v1 action cast file");
  }
  return parsed as ActionCastFile;
};

/** Regenerate per-step renders (with recorded timing) for animated playback. */
export const renderActionFrames = <S>(
  block: InteractiveBlock<S>,
  inputs: readonly RecordedInput[],
): SessionFrame<S>[] => {
  const frames: SessionFrame<S>[] = [
    { atMs: 0, state: block.initialState, lines: block.toLines(block.initialState) },
  ];
  let state = block.initialState;
  for (const entry of inputs) {
    state = block.reduce(state, entry.input);
    frames.push({ atMs: entry.atMs, state, lines: block.toLines(state) });
  }
  return frames;
};
