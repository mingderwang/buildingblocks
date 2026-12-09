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
import { promisify } from "node:util";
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

/** fx --json shape is not pinned here: take known text fields, else raw text. */
const extractText = (stdout: string): string => {
  const trimmed = stdout.trim();
  if (trimmed === "") return "(empty answer)";
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === "string") {
      const single = parsed.trim();
      if (single !== "") return single;
    } else if (typeof parsed === "object" && parsed !== null) {
      for (const key of ["content", "text", "result", "output", "message"]) {
        const value = (parsed as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim() !== "") return value;
      }
    }
  } catch {
    // Not JSON — stdout itself is the answer.
  }
  return trimmed;
};

const execFileAsync = promisify(execFile);

/** One poll: skip when the previous fx call is still running, redraw always. */
const poll = (redraw: () => void): void => {
  if (state.pending) return;
  state = { ...state, pending: true, error: "" };
  redraw();
  execFileAsync("fx", ["ask", "--json", state.prompt], {
    timeout: FX_TIMEOUT_MS,
  })
    .then(({ stdout }) => {
      state = {
        ...state,
        pending: false,
        answer: extractText(String(stdout)),
        updatedAt: new Date().toISOString(),
        polls: state.polls + 1,
      };
    })
    .catch((cause: unknown) => {
      state = {
        ...state,
        pending: false,
        error: cause instanceof Error ? cause.message : String(cause),
        polls: state.polls + 1,
      };
    })
    .finally(() => redraw());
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
