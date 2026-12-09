/**
 * Complete MCP demo (TUI + agent server) using this SDK's BlockDef.
 *
 * Run interactively:
 *   node examples/mcp-counter.ts
 *
 * Build + register as MCP server for fx:
 *   npx scriptc build examples/mcp-counter.ts -o dist/apps/mcp-counter
 *   /mcp add mcp-counter -- /ABS/PATH/to/dist/apps/mcp-counter mcp
 *
 * Then prompt fx:
 *   Use mcp-counter snapshot.
 *   Use mcp-counter act with ref "actions" action "select" args ["increment"], then snapshot.
 */
import { runApp, text, type Frame, Listbox } from "tui";
import { agentServer } from "tui/agent";
import type { BlockDef } from "../src/blocks/types.ts";

interface CounterState {
  readonly count: number;
}

const counterBlock: BlockDef<CounterState> = {
  name: "mcp-counter",
  initialState: { count: 0 },
  toLines: (s) => [`count: ${s.count}`],
};

let state: CounterState = counterBlock.initialState;
let selected = "increment";

const actions = [
  { value: "increment", label: "Increment (+1)" },
  { value: "decrement", label: "Decrement (-1)" },
  { value: "reset", label: "Reset (0)" },
] as const;

const apply = (action: string): void => {
  if (action === "increment") state = { count: state.count + 1 };
  else if (action === "decrement") state = { count: state.count - 1 };
  else if (action === "reset") state = { count: 0 };
};

const view = (frame: Frame): void => {
  const lines = counterBlock.toLines(state);
  lines.forEach((line, i) => {
    text(frame, 1, 1 + i, line, frame.theme.heading);
  });

  const listRect = {
    x: frame.rect.x,
    y: frame.rect.y + 2,
    columns: frame.rect.columns,
    rows: Math.max(1, frame.rect.rows - 2),
  };

  Listbox.Root(
    frame,
    {
      id: "actions",
      label: "Actions",
      items: [...actions],
      value: selected,
      onValueChange: (value) => {
        selected = value;
        apply(value);
      },
    },
    (root) => Listbox.Content(root, listRect),
  );
};

if (import.meta.main) {
  runApp({
    view,
    fps: 20,
    agent: agentServer({ name: counterBlock.name, allow: () => true }),
  });
}
