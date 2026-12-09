/**
 * Tour of the term features: live child stdio through a TermBlock, cast
 * round-trip, status lifecycle, and banner strings.
 *
 *   bun examples/term-demo.ts
 *   node examples/term-demo.ts
 *
 * No TTY, no node-pty, no network needed — everything runs on pipes and
 * the pure SDK core.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  createLineBuffer,
  TermStream,
  type TermChunk,
} from "../src/blocks/term.ts";
import {
  chunkToEvent,
  clearStatusFile,
  eventToChunk,
  queryStatus,
  readStatusFile,
  safeTitle,
  writeStatusFile,
} from "../src/replay/termcast.ts";

const execFileAsync = promisify(execFile);
const now = (): number => Date.now();

const section = (title: string): void => {
  process.stdout.write(`\n== ${title} ==\n`);
};

const show = (label: string, lines: readonly string[]): void => {
  process.stdout.write(`${label}:\n`);
  for (const line of lines) process.stdout.write(`  ${line}\n`);
};

const main = async (): Promise<void> => {
  // 1. Live child stdout + stderr through one block.
  section("1. live child stdio through a TermBlock");
  const dir = await mkdtemp(join(tmpdir(), "term-demo-"));
  await writeFile(join(dir, "a.txt"), "a");
  await writeFile(join(dir, "b.txt"), "b");
  const monitor = createLineBuffer("term-demo", { capacity: 50 });
  let state = monitor.initialState;
  const feed = async (
    run: Promise<{ stdout: string; stderr: string }>,
  ): Promise<void> => {
    const out = await run.then(
      (r) => ({ ok: true as const, ...r }),
      (e: unknown) => ({
        ok: false as const,
        stdout: (e as { stdout?: unknown }).stdout,
        stderr: (e as { stderr?: unknown }).stderr,
      }),
    );
    for (const [text, stream] of [
      [out.stdout, TermStream.Stdout],
      [out.stderr, TermStream.Stderr],
    ] as const) {
      if (typeof text === "string" && text !== "") {
        const chunk: TermChunk = { stream, data: text, atMs: now() };
        state = monitor.ingest(state, chunk);
      }
    }
  };
  await feed(execFileAsync("ls", [dir]));
  await feed(execFileAsync("ls", [join(dir, "does-not-exist")]));
  show("block render", monitor.toLines(state));
  await rm(dir, { recursive: true });

  // 2. Stdin chunks join the same buffer, split across writes.
  section("2. stdin with split writes");
  state = monitor.ingest(state, {
    stream: TermStream.Stdin,
    data: "hel",
    atMs: now(),
  });
  state = monitor.ingest(state, {
    stream: TermStream.Stdin,
    data: "lo\n",
    atMs: now(),
  });
  show("block render", monitor.toLines(state).slice(-3));

  // 3. Record -> play round trip through cast events.
  section("3. cast round trip preserves bytes and timing");
  const t0 = 1000;
  const chunks: TermChunk[] = [
    { stream: TermStream.Stdout, data: "first\n", atMs: 1100 },
    { stream: TermStream.Stdin, data: "q", atMs: 1200 },
    { stream: TermStream.Stderr, data: "warn\n", atMs: 1500 },
  ];
  const replay = createLineBuffer("term-demo-replay");
  let replayed = replay.initialState;
  for (const chunk of chunks) {
    const back = eventToChunk(chunkToEvent(chunk, t0), t0);
    replayed = replay.ingest(replayed, back);
  }
  show("replayed render", replay.toLines(replayed));

  // 4. Status lifecycle in an isolated dir.
  section("4. status lifecycle");
  const statusDir = await mkdtemp(join(tmpdir(), "term-demo-status-"));
  const idle = await queryStatus(statusDir);
  process.stdout.write(`before: ${idle.active ? "recording" : "idle"}\n`);
  await writeStatusFile(
    {
      pid: process.pid,
      path: "dist/casts/demo.cast",
      startedAt: new Date().toISOString(),
      command: "demo",
    },
    statusDir,
  );
  const live = await queryStatus(statusDir);
  process.stdout.write(
    `during: ${live.active && live.status ? `recording ${live.status.path} (pid ${live.status.pid})` : "idle"}\n`,
  );
  await clearStatusFile(statusDir);
  const after = await readStatusFile(statusDir);
  process.stdout.write(`after: ${after === undefined ? "idle" : "recording"}\n`);
  await rm(statusDir, { recursive: true });

  // 5. Banner strings the app would set (sanitized for OSC).
  section("5. banner strings");
  show("banners", [
    safeTitle("● recording demo.cast — 3 out / 1 err / 1 in — Ctrl+Q stops"),
    safeTitle("▶ playing demo.cast — 4/9 — any key stops"),
    safeTitle("■ recorded demo.cast"),
  ]);

  process.stdout.write("\ndone — all term features exercised\n");
};

if (import.meta.main) {
  await main();
}
