/**
 * Run a command, capture its stdio into a TermBlock, render live, and save a cast.
 *
 * Usage:
 *   bun examples/term-run.ts -- ls -la
 *   bun examples/term-run.ts -- ping -c 3 127.0.0.1
 *
 * Shows how stdio becomes block state (`ingest`) and `toLines(state)` drives
 * both live display and a replayable cast file.
 */
import { spawn } from "node:child_process";
import { createLineBuffer, TermStream, type TermChunk } from "../src/blocks/term.ts";
import { writeCastFile, type CastFile, type CastFrame } from "../src/replay/cast.ts";

const usage = (): never => {
  console.error("Usage: bun examples/term-run.ts -- <command> [args...]");
  process.exit(2);
};

const sep = process.argv.indexOf("--");
const raw = sep === -1 ? process.argv.slice(2) : process.argv.slice(sep + 1);
const cmd = raw[0] ?? usage();
const args = raw.slice(1);

const block = createLineBuffer(`run:${cmd}`, {
  capacity: 200,
  sources: [TermStream.Stdout, TermStream.Stderr],
});

let state = block.initialState;
const startedAt = Date.now();
const frames: CastFrame[] = [{ atMs: 0, lines: block.toLines(state) }];

const render = (): void => {
  const lines = block.toLines(state);
  if (process.stdout.isTTY) {
    process.stdout.write(`\x1b[2J\x1b[H${lines.join("\n")}\n`);
  }
};

const pushFrame = (): void => {
  frames.push({ atMs: Date.now() - startedAt, lines: block.toLines(state) });
};

const onChunk = (stream: TermStream, data: Buffer): void => {
  const chunk: TermChunk = { stream, data: data.toString("utf8"), atMs: Date.now() };
  state = block.ingest(state, chunk);
  pushFrame();
  render();
};

render();

const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] as const });

child.stdout.on("data", (data: Buffer) => onChunk(TermStream.Stdout, data));
child.stderr.on("data", (data: Buffer) => onChunk(TermStream.Stderr, data));

child.on("error", (error) => {
  const message = error instanceof Error ? error.message : String(error);
  const chunk: TermChunk = { stream: TermStream.Stderr, data: `${message}\n`, atMs: Date.now() };
  state = block.ingest(state, chunk);
  pushFrame();
  render();
});

child.on("close", async (code) => {
  const statusLine = `exit: ${code ?? "null"}`;
  const chunk: TermChunk = { stream: TermStream.Stderr, data: `${statusLine}\n`, atMs: Date.now() };
  state = block.ingest(state, chunk);
  pushFrame();

  if (!process.stdout.isTTY) {
    for (const line of block.toLines(state)) console.log(line);
  } else {
    render();
  }

  const width = Math.max(1, ...frames.flatMap((f) => f.lines.map((l) => [...l].length)));
  const height = Math.max(1, ...frames.map((f) => f.lines.length));
  const cast: CastFile = {
    version: 2,
    width,
    height,
    title: `run:${cmd}`,
    frames,
  };
  const outPath = `dist/casts/run-${Date.now()}.cast.json`;
  await writeCastFile(outPath, cast);
  console.error(`\nsaved cast: ${outPath}`);
  process.exit(code ?? 1);
});
