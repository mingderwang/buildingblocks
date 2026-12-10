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
- `register(block)` — `Promise<void>`; duplicate `name` throws
  DuplicateBlockError, it never overwrites.
- `get(name)` — `Promise<BlockDef<unknown>>`; throws UnknownBlockError.
- `list()` — sorted names. `clear()` — empties the store (tests).

## `src/agents/wrap.ts`

- `redactLines(block, state)` — `hidden` returns `[]`, `secret` returns
  `"[redacted]"` per line, otherwise the real lines.
- `allowStep(policy, step)` — `Promise<void>`; throws AgentDeniedError;
  `denyRefs` wins, then the `allowRefs` allowlist when present.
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
- `visibleText(text)` (`MAX_LINE_GLYPHS` = 160) — display form of a
  captured line: ANSI escapes (CSI/OSC/DCS), control bytes, and
  trailing whitespace stripped; overlong lines truncated. States and
  casts keep raw bytes; only `toLines` sanitizes, so fullscreen apps
  (vim, kitty-query storms) render as readable text, not escape soup.
- Cast bridges in `src/replay/termcast.ts`: `chunkToEvent` / `eventToChunk`
  (stdin ↔ `"i"`, stdout/stderr ↔ `"o"`). `examples/termcast.ts` runs its
  recorder and player through a line buffer, so the banner counts and the
  end-of-play summary come from block state, not ad-hoc counters.

## `src/blocks/interactive.ts` + `src/replay/session.ts` — generic recorder

- `BlockInput` — `{ key }`: the human-side counterpart of the agent-side
  `BlockStep`. `InteractiveBlock<S>` adds a pure `reduce(state, input)`.
- `decodeKeys(chunk)` — raw terminal bytes to key inputs (arrows, enter,
  backspace, tab, escape, ctrl+c/q); pure, no TTY needed.
- `driveSession(block, source, { onFrame? })` — the one generic recorder:
  folds any async input source into states, renders each frame with the
  block's own `toLines`, and returns `{ finalState, inputs }`.
- `replaySession` / `verifyReplay` — re-fold the log through the same
  block; mismatch means the block is not deterministic.
- `serializeActionCast` / `parseActionCast` — versioned action-log files
  (`{ block, finalState, inputs }`).
- `renderActionFrames(block, inputs)` — per-step renders with recorded
  timing for animated playback.
- `examples/interactive.ts` — counter written once; `record` drives it
  from raw stdin, `play` verifies determinism then animates the replay.
- `src/replay/stdio.ts` — shared v1 stdio-cast shape (`StdioCast` +
  `serialize`/`parse`). `cast.framesFromChunks` re-folds raw chunks
  through a line buffer, so frame players play stdio casts too:
  `recplay play` accepts v2 frames and v1 stdio chunks interchangeably.

## `src/mcp/server.ts` + `src/mcp/session.ts` — SDK-native MCP server

- Stdio JSONL JSON-RPC 2.0 — the same framing `fx` consumes. No `tui`
  dependency: `serveMcp(handlers, { name })` turns any session into an
  MCP server `fx mcp add` can register.
- Covered: `initialize` version negotiation (2025-11-25 down to
  2024-11-05), `notifications/initialized`, `ping`, `tools/list`,
  `tools/call` (`snapshot` + `act` with JSON schemas), standard
  JSON-RPC errors, batch arrays. Unknown notifications are ignored.
- `createBlockSession(registry, { policy? })` — live states seeded from
  `initialState`; `snapshot` redacts secrets; `act` checks the allow
  policy then runs the block's own `reduce`. Non-interactive blocks,
  unknown blocks, and denied steps return `isError` results, not
  protocol errors.
- `examples/mcp-serve.ts` — registers the counter block and serves it:
  `node examples/mcp-serve.ts`, or
  `fx mcp add blocks -- node examples/mcp-serve.ts`.
- `isPlaybackStopKey(chunk)` — playback stop classifier: real keypresses
  (and Ctrl+C) stop, terminal replies to replayed queries (CPR, DA,
  XTGETTCAP/DCS, OSC answers, all ESC-led) are ignored. Without it,
  replaying apps like vim self-aborts as soon as the terminal answers
  the first replayed device query.
- `examples/session-demo.ts` — scripted tour of the whole recorder (drive,
  save, verify, tamper-reject, frames, key decoding). No TTY needed.

## `examples/mcp-counter.ts` — MCP counter demo (SDK + tui transport)

- Demonstrates the SDK-first agent pattern with a real `snapshot/act` MCP flow.
- SDK pieces used: `BlockDef`, `createRegistry`, `agentNameFor`, `deployBlock`.
- Transport/runtime: `tui` `runApp` + `agentServer` (exposes `<app> mcp` for `fx`).
- Actions are exposed through the TUI listbox (`actions`): `increment`, `decrement`, `reset`.

```bash
# run locally (Node 24+)
node examples/mcp-counter.ts

# build binary
npx scriptc build examples/mcp-counter.ts -o dist/apps/mcp-counter

# register in fx (inside fx session, use absolute path)
/mcp add mcp-counter -- /ABS/PATH/to/dist/apps/mcp-counter mcp
```

Example `fx` prompts:

```text
Use mcp-counter snapshot.
Use mcp-counter act with ref "actions" action "select" args ["increment"], then snapshot.
```

## `src/replay/cast.ts` — scripted frame casts

- `recordCast(block, title, steps)` — fold scripted state updates into
  timed `{ atMs, lines }` frames, with width/height derived from content.
- `serializeCast` / `parseCast` (v2 validation), `writeCastFile` /
  `readCastFile`, `playCast(cast, { speed?, onFrame? })` — reprint frames
  on their recorded schedule. Used by `examples/recplay.ts`.

## `src/replay/termcast.ts` — real terminal-session casts

- Asciinema-v2 layout (header + `[sec, "o"|"i", data]` lines). stdin maps
  to `"i"`; stdout/stderr merge into `"o"` (the format has no stderr).
- `isStopKey` (Ctrl+Q), `defaultRecordPath` (timestamped under
  `dist/casts/`), `listCasts` / `pickNewest` (newest-first playback).
- Status ground truth: `writeStatusFile` / `readStatusFile` /
  `clearStatusFile` (`dist/casts/.recording.json`), `isPidAlive`,
  `queryStatus` (verifies the PID, cleans stale locks).
- `safeTitle` — strips control bytes before embedding text in the OSC
  title banner. `examples/termcast.ts` re-emits the banner every 5s so
  shell overwrites heal, and rings the bell on stop.
- Recording needs the `node-pty` dependency and must run under plain
  `node` (`bun run record`), not Bun — node-pty's native fork fails
  under the Bun runtime. `bun run play` / `status` work anywhere.
- Two playback modes: `termcast play` replays raw bytes (terminal-faithful
  layout — the right player for real apps; warns on terminal-size
  mismatch), while `recplay play` renders sanitized line frames (the
  right viewer for reviewing what happened). `termcast play` accepts v1
  stdio casts directly via the shared `loadPlayableCast` loader, and
  `recplay` points at it with a hint when it line-renders a stdio cast.
