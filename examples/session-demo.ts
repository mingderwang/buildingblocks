/**
 * Scripted tour of the generic recorder — no TTY needed.
 *
 *   bun examples/session-demo.ts
 *   node examples/session-demo.ts
 *
 * Drives an interactive block from a scripted source, saves the action log,
 * replays it through the same block to prove determinism, shows a tampered
 * log failing verification, and renders the animated frames.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decodeKeys,
  type BlockInput,
  type InteractiveBlock,
} from "../src/blocks/interactive.ts";
import {
  driveSession,
  parseActionCast,
  renderActionFrames,
  serializeActionCast,
  verifyReplay,
} from "../src/replay/session.ts";

interface Counter {
  readonly count: number;
}

const counter: InteractiveBlock<Counter> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`],
  reduce: (state, input) =>
    input.key === "+"
      ? { count: state.count + 1 }
      : input.key === "-"
        ? { count: state.count - 1 }
        : state,
};

const section = (title: string): void => {
  process.stdout.write(`\n== ${title} ==\n`);
};

const main = async (): Promise<void> => {
  const scripted: BlockInput[] = [
    { key: "+" },
    { key: "+" },
    { key: "up" },
    { key: "-" },
    { key: "x" },
  ];
  async function* source(): AsyncGenerator<BlockInput> {
    yield* scripted;
  }

  // 1. Drive and render every frame.
  section("1. driveSession renders each step");
  const seen: string[] = [];
  const result = await driveSession(counter, source(), {
    onFrame: (frame) => {
      seen.push(`t=${frame.atMs}ms ${frame.lines.join(" ")}`);
    },
  });
  for (const line of seen) process.stdout.write(`  ${line}\n`);
  process.stdout.write(`  final: Count: ${result.finalState.count}\n`);

  // 2. Save, reload, verify determinism.
  section("2. save + reload + verify");
  const dir = await mkdtemp(join(tmpdir(), "session-demo-"));
  const path = join(dir, "counter.action.json");
  await writeFile(
    path,
    serializeActionCast({
      version: 1,
      block: counter.name,
      finalState: result.finalState,
      inputs: result.inputs,
    }),
    "utf8",
  );
  const loaded = parseActionCast(await readFile(path, "utf8"));
  const verdict = verifyReplay(counter, {
    finalState: loaded.finalState as Counter,
    inputs: loaded.inputs,
  });
  process.stdout.write(
    `  replay of ${loaded.inputs.length} inputs: ${verdict.ok ? "deterministic ✓" : "MISMATCH ✗"}\n`,
  );

  // 3. Tampered log fails.
  section("3. tampered log fails verification");
  const bad = verifyReplay(counter, {
    finalState: { count: 999 },
    inputs: loaded.inputs,
  });
  process.stdout.write(`  tampered finalState: ${bad.ok ? "ok (BUG)" : "rejected ✓"}\n`);

  // 4. Animated frames with recorded timing.
  section("4. rendered frames carry timing");
  for (const frame of renderActionFrames(counter, loaded.inputs)) {
    process.stdout.write(`  t=${frame.atMs}ms ${frame.lines.join(" ")}\n`);
  }

  // 5. Raw bytes become inputs.
  section("5. decodeKeys");
  const esc = String.fromCharCode(27);
  const keys = decodeKeys(Buffer.from(`a${esc}[A\r`));
  process.stdout.write(
    `  "a" + Up + Enter -> ${keys.map((k) => k.key).join(", ")}\n`,
  );

  await rm(dir, { recursive: true });
  process.stdout.write("\ndone — generic recorder tour complete\n");
};

if (import.meta.main) {
  await main();
}
