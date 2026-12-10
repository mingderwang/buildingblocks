# tui-buildingblocks

Agent-first TUI building-block SDK. Blocks are pure data plus a deterministic
render, so an LLM can construct, diff, and test them with no terminal. Any
block doubles as a deployable agent via `tui/agent` (`snapshot`/`act`).

- [SDK design](docs/SDK-DESIGN.md) — goals, architecture, agent loop
- [Runtime](docs/RUNTIME.md) — Bun vs Node 24+ split
- [API reference](docs/API.md) — modules, functions, types, errors
- [Agent guide](docs/AGENTS-GUIDE.md) — how an LLM discovers, drives, and deploys blocks

## Quickstart

```bash
bun install
bun run typecheck
bun test
```

Run the demo block (Bun):

```bash
bun examples/cli.ts render --count 3
```

For a TUI/agent app (needs `tui` + Node 24+), see `examples/fx-ticker.ts`. For a complete MCP counter demo (snapshot/act), see `examples/mcp-counter.ts`:

```bash
npx scriptc build examples/mcp-counter.ts -o dist/apps/mcp-counter
# in fx:
/mcp add mcp-counter -- /ABS/PATH/to/dist/apps/mcp-counter mcp
```

## Layout

```text
src/blocks/   BlockDef, registry, term + interactive block types (no tui import)
src/agents/   allow/redact helpers + peer calling (async, tagged errors)
src/replay/   cast formats, generic session recorder, status helpers
src/deploy/   pure deploy-command builders
examples/     counter + fx-ticker need tui + Node 24+; the rest run on Bun alone
tests/        bun test suite, no terminal needed
```

## Recording

Record any terminal session (needs `node-pty`, run under `node`):

```bash
bun run record
bun run play
bun examples/termcast.ts status
```

Record an interactive block app (generic recorder, needs a TTY):

```bash
bun examples/interactive.ts record
bun examples/interactive.ts play
```

Try the scripted tours (no TTY needed):

```bash
bun examples/session-demo.ts
bun examples/term-demo.ts
```

Serve blocks as an MCP server (any MCP client, e.g. `fx`):

```bash
node examples/mcp-serve.ts
fx mcp add blocks -- node examples/mcp-serve.ts
```

## Rules

Bun owns install/test/typecheck. Never add npm/pnpm/yarn lockfiles — commit
`bun.lock`. See `AGENTS.md` at the workspace root for the full rule set.
