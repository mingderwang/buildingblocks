/**
 * fx-driven live TUI demo (Vercel TUI display + fx agent).
 *
 * Polls `fx ask --json "<prompt>"` on an interval, redraws the screen with the
 * latest answer, and keeps polling until you quit with Ctrl+C.
 *
 * Run:
 *   bun examples/fx-ticker.ts "In one sentence, why is the sky blue?"
 *   node examples/fx-ticker.ts "In one sentence, why is the sky blue?"  # Node 24+
 *
 * Requires: `fx` CLI installed (`curl -fsSL https://fx.sh/setup.sh | bash`).
 */
import { execFile } from "node:child_process";
import { runApp, text, type Frame } from "tui";
import { agentServer } from "tui/agent";
import type { BlockDef } from "../src/blocks/types.ts";

interface TickerState {
  readonly prompt: string;
  readonly answer: string;
  readonly updatedAt: string;
  readonly error: string;
  readonly pending: boolean;
  readonly polls: number;
}

const POLL_MS = 15000;
const FX_TIMEOUT_MS = 60000;

const defaultPrompt =
  "In one short sentence, what is the time complexity of quicksort?";

const tickerBlock: BlockDef<TickerState> = {
  name: "fx-ticker",
  initialState: {
    prompt: process.argv[2] ?? defaultPrompt,
    answer: "waiting for first fx ask…",
    updatedAt: "-",
    error: "",
    pending: false,
    polls: 0,
  },
  toLines: (s) => [
    `ask: ${s.prompt}`,
    `answer: ${s.pending ? "(thinking…)" : s.answer}`,
    `updated: ${s.updatedAt} · polls: ${s.polls}`,
    ...(s.error === "" ? [] : [`error: ${s.error}`]),
    "Ctrl+C quits.",
  ],
};

let state: TickerState = tickerBlock.initialState;

const view = (frame: Frame): void => {
  tickerBlock.toLines(state).forEach((line, row) => {
    text(
      frame,
      1,
      1 + row,
      line,
      row === 0 ? frame.theme.heading : frame.theme.muted,
    );
  });
};

interface FxJsonAnswer {
  readonly content?: unknown;
  readonly text?: unknown;
  readonly result?: unknown;
  readonly output?: unknown;
  readonly message?: unknown;
}

const firstNonEmpty = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const single = value.trim();
  return single === "" ? undefined : single;
};

/** fx --json shape is not pinned here: take known text fields, else raw text.
 * Static property reads (not computed keys on the raw parse result) keep
 * this function out of scriptc's dynamic tier (SC6101). */
const extractText = (stdout: string): string => {
  const trimmed = stdout.trim();
  if (trimmed === "") return "(empty answer)";
  try {
    const parsed: unknown = JSON.parse(trimmed);
    const single = firstNonEmpty(parsed);
    if (single !== undefined) return single;
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      const answer = parsed as FxJsonAnswer;
      for (const candidate of [
        answer.content,
        answer.text,
        answer.result,
        answer.output,
        answer.message,
      ]) {
        const text = firstNonEmpty(candidate);
        if (text !== undefined) return text;
      }
    }
  } catch {
    // Not JSON — stdout itself is the answer.
  }
  return trimmed;
};

/** One poll: skip when the previous fx call is still running, redraw always.
 * Callback form (not promisified): scriptc has no lowering for the
 * promisified execFile `.then` (SC2020), while the callback form compiles. */
const poll = (redraw: () => void): void => {
  if (state.pending) return;
  state = { ...state, pending: true, error: "" };
  redraw();
  execFile(
    "fx",
    ["ask", "--json", state.prompt],
    { timeout: FX_TIMEOUT_MS },
    (error, stdout) => {
      if (error !== null) {
        state = {
          ...state,
          pending: false,
          error: error.message,
          polls: state.polls + 1,
        };
      } else {
        state = {
          ...state,
          pending: false,
          answer: extractText(String(stdout)),
          updatedAt: new Date().toISOString(),
          polls: state.polls + 1,
        };
      }
      redraw();
    },
  );
};

if (import.meta.main) {
  const app = runApp({
    view,
    fps: 4,
    agent: agentServer({ name: tickerBlock.name, allow: () => true }),
  });
  poll(() => app.redraw());
  const timer = setInterval(() => poll(() => app.redraw()), POLL_MS);
  timer.unref();
}
