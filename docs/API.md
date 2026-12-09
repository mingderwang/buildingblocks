# API reference

Pure modules first — none of these import `tui`, so they run under Bun with
no terminal and no Node 24.

## `src/blocks/types.ts`

- `BlockDef<S>` — `{ name, initialState, toLines, visibility? }`.
  `toLines(state)` is the agent contract: same state, same `string[]`.
- `AgentVisibility` — `"default" | "secret" | "hidden"`, mirroring
  `tui/agent` component policy.
- `BlockStep` — `{ ref, action, args? }`: one addressable action on a block.
- `AllowPolicy` — `{ allowRefs?, denyRefs? }`: which refs an agent may act on.

```ts
const counter: BlockDef<{ count: number }> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (s) => [`Count: ${s.count}`],
};
```

## `src/blocks/registry.ts`

- `createRegistry()` — isolated in-memory store; callers own one, the lib
  keeps no global singleton.
- `register(block)` — `Effect<void, DuplicateBlockError>`; duplicate `name`
  fails typed, it never overwrites.
- `get(name)` — `Effect<BlockDef<unknown>, UnknownBlockError>`.
- `list()` — sorted names. `clear()` — empties the store (tests).

## `src/agents/wrap.ts`

- `redactLines(block, state)` — `hidden` returns `[]`, `secret` returns
  `"[redacted]"` per line, otherwise the real lines.
- `allowStep(policy, step)` — `Effect<void, AgentDeniedError>`; `denyRefs`
  wins, then the `allowRefs` allowlist when present.
- `mcpAddCommand(app, bin)` — builds `fx mcp add <app> -- <bin> mcp`.
- `agentNameFor(block)` — the block name; the MCP identity.

## `src/agents/peers.ts`

- `Peer` — `{ snapshot(), act(steps) }`: the minimal surface one agent needs
  to drive another, whatever framework the peer runs.
- `snapshotPeer(name, peer, { timeoutMs? })` — default 5s timeout, retried
  once, failures typed as `PeerError`.
- `actOnPeer(name, peer, steps, { timeoutMs? })` — same bounds for acting.

## `src/deploy/deploy.ts`

- `deployBlock(block, { entry, outDir? })` — pure plan, no side effects:
  `runCommand` (`node <entry>`), `mcpCommand` (`fx mcp add …`), 
  `nativeBuildCommand` (`npx scriptc build … -o <binary>`), `binary`.

## `examples/counter.ts`

The only `tui`/`tui/agent` importer. Binds `counterBlock.toLines` to a
`runApp` view and exposes `agentServer({ name: "counter", allow })`.
Run under Node 24+; the headless `createTestApp` round-trip is sketched in
its comments, not in the `bun test` gate.

## `src/blocks/term.ts` — terminal I/O as block input

- `TermStream` — `"stdin" | "stdout" | "stderr"`.
- `TermChunk` — `{ stream, data, atMs }`: one raw slice of a stream.
- `TermBlock<S>` — a `BlockDef` plus `sources` (which streams `ingest`
  accepts) and a pure `ingest(state, chunk)` reducer.
- `isTermBlock(block)` — narrows a registry entry to a term block.
- `createLineBuffer(name, { capacity?, sources? })` — ready-made block
  keeping the last N lines per stream plus live partials, rendered as
  `[out]/[err]/[in]` prefixed lines.
- Cast bridges in `src/replay/termcast.ts`: `chunkToEvent` / `eventToChunk`
  (stdin ↔ `"i"`, stdout/stderr ↔ `"o"`). `examples/termcast.ts` runs its
  recorder and player through a line buffer, so the banner counts and the
  end-of-play summary come from block state, not ad-hoc counters.
