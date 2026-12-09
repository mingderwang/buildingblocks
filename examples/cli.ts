/**
 * CLI example (no UI SDK).
 *
 * Usage:
 *   bun examples/cli.ts render --count 3
 *   bun examples/cli.ts inc --count 3 --by 2
 *   bun examples/cli.ts dec --count 3
 *   bun examples/cli.ts reset
 *   bun examples/cli.ts plan
 */
import { Effect } from "effect";
import { createRegistry, deployBlock, redactLines } from "../src/index.ts";
import { counterBlock, decrement, increment, reset, type CounterState } from "./counter-block.ts";

const readArg = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
};

const readIntArg = (name: string, fallback: number): number => {
  const raw = readArg(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) {
    throw new Error(`--${name} must be an integer`);
  }
  return value;
};

const usage = (): string =>
  [
    "Usage:",
    "  bun examples/cli.ts render --count <n>",
    "  bun examples/cli.ts inc --count <n> [--by <n>]",
    "  bun examples/cli.ts dec --count <n> [--by <n>]",
    "  bun examples/cli.ts reset",
    "  bun examples/cli.ts plan",
  ].join("\n");

const main = async (): Promise<void> => {
  const command = process.argv[2] ?? "help";
  const count = readIntArg("count", counterBlock.initialState.count);
  const by = readIntArg("by", 1);
  const state: CounterState = { count };

  const registry = createRegistry();
  await Effect.runPromise(registry.register(counterBlock));

  switch (command) {
    case "render": {
      for (const line of redactLines(counterBlock, state)) console.log(line);
      return;
    }
    case "inc": {
      const next = increment(state, by);
      for (const line of counterBlock.toLines(next)) console.log(line);
      return;
    }
    case "dec": {
      const next = decrement(state, by);
      for (const line of counterBlock.toLines(next)) console.log(line);
      return;
    }
    case "reset": {
      for (const line of counterBlock.toLines(reset())) console.log(line);
      return;
    }
    case "plan": {
      const names = await Effect.runPromise(registry.list());
      const plan = deployBlock(counterBlock, { entry: "examples/cli.ts" });
      console.log(`blocks: ${names.join(", ")}`);
      console.log(`run: ${plan.runCommand}`);
      console.log(`mcp: ${plan.mcpCommand}`);
      console.log(`native: ${plan.nativeBuildCommand}`);
      return;
    }
    case "help":
    default: {
      console.log(usage());
      if (command !== "help") process.exitCode = 1;
    }
  }
};

await main();
