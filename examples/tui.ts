/**
 * Terminal UI example (no external UI SDK, raw ANSI + stdin).
 *
 * Run:
 *   bun examples/tui.ts
 */
import { counterBlock, decrement, increment, reset, type CounterState } from "./counter-block.ts";

const ESC = "\x1b[";
const HIDE_CURSOR = `${ESC}?25l`;
const SHOW_CURSOR = `${ESC}?25h`;
const CLEAR = `${ESC}2J${ESC}H`;

let state: CounterState = counterBlock.initialState;

const render = (): void => {
  const lines = counterBlock.toLines(state);
  const body = [CLEAR, "Building Blocks TUI example", "---------------------------", "", ...lines, ""]
    .join("\n");
  process.stdout.write(body);
};

const shutdown = (): void => {
  process.stdout.write(`${SHOW_CURSOR}\n`);
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdin.pause();
};

const onKey = (key: string): void => {
  if (key === "\u0003" || key === "q") {
    shutdown();
    process.exit(0);
  }
  if (key === "+" || key === "=") {
    state = increment(state);
    render();
    return;
  }
  if (key === "-") {
    state = decrement(state);
    render();
    return;
  }
  if (key === "r") {
    state = reset();
    render();
  }
};

const main = (): void => {
  if (!process.stdin.isTTY) {
    console.error("This example needs an interactive TTY.");
    process.exit(1);
  }

  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdout.write(HIDE_CURSOR);
  process.on("SIGINT", () => {
    shutdown();
    process.exit(0);
  });
  process.stdin.on("data", (key: string) => onKey(key));
  render();
};

main();
