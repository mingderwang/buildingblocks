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
src/blocks/   pure block types + registry (no tui import)
src/agents/   allow/redact helpers + peer calling (Effect)
src/deploy/   pure deploy-command builders
examples/     counter + fx-ticker need tui; recplay + termcast + term-demo run on Bun alone
tests/        bun test suite, no terminal needed
```

## Rules

Bun owns install/test/typecheck. Never add npm/pnpm/yarn lockfiles — commit
`bun.lock`. See `AGENTS.md` at the workspace root for the full rule set.
