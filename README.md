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

Run the demo block (needs Node.js 24+):

```bash
node examples/counter.ts
```

Register the running demo so other LLMs can drive it:

```bash
npx scriptc build examples/counter.ts -o dist/apps/counter
fx mcp add counter -- dist/apps/counter mcp
```

## Layout

```text
src/blocks/   BlockDef, registry, term + interactive block types (no tui import)
src/agents/   allow/redact helpers + peer calling (Effect)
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

## Rules

Bun owns install/test/typecheck. Never add npm/pnpm/yarn lockfiles — commit
`bun.lock`. See `AGENTS.md` at the workspace root for the full rule set.
