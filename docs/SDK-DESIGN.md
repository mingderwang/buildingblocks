# Building-Block SDK for AI Agents — Design

Small, agent-first SDK. Blocks are pure data with deterministic rendering, so agents can construct, inspect, test, and compose them without a UI runtime.

## Goals

1. Blocks are pure and deterministic (`toLines(state)`).
2. Blocks are addressable by name through a registry.
3. Agents can snapshot/act on peers through a small typed interface (timeout + retry).
4. Deploy plans are pure command builders (no spawning, no side effects).
5. Minimal surface: `effect` + `tui` + `node-pty` (recording only).

## Structure

```text
src/
  blocks/types.ts        # BlockDef, visibility, step/policy types
  blocks/registry.ts     # in-memory registry (Effect, typed errors)
  blocks/term.ts         # TermBlock: stdin/stdout/stderr as ingestible sources
  blocks/interactive.ts  # InteractiveBlock: BlockDef + pure reducer, key decoder
  agents/wrap.ts         # redaction + allow policy + command helpers
  agents/peers.ts        # peer snapshot/act with timeout/retry
  replay/cast.ts         # scripted frame casts
  replay/session.ts      # generic recorder: drive/replay/verify action logs
  replay/termcast.ts     # real-session casts, status file, banner helpers
  deploy/deploy.ts       # deploy command plan
  index.ts               # public exports
examples/
  counter.ts             # tui/agent block app (needs tui + Node 24+)
  fx-ticker.ts           # fx ask driving live TUI data (needs tui + Node 24+)
  recplay.ts             # scripted cast record/play (Bun alone)
  termcast.ts            # pty record/play/status (needs node-pty, run under node)
  term-demo.ts           # scripted term-features tour (Bun alone)
  interactive.ts         # generic-recorder counter app (TTY to record)
  session-demo.ts        # scripted recorder tour (Bun alone)
```

## Core concepts

- `BlockDef<S>`: `{ name, initialState, toLines, visibility? }`. `toLines` is the agent contract.
- `AgentVisibility`: `default` / `secret` (redacted as `[redacted]`) / `hidden` (omitted).
- `createRegistry()`: local registry; callers own the instance (no global singleton).
- `allowStep(policy, step)`: explicit allow/deny by ref.
- `snapshotPeer` / `actOnPeer`: bounded peer calls returning typed `PeerError` on failure.
- `deployBlock(block, { entry })`: returns run/mcp/native command strings.
- `TermBlock`: terminal I/O as block input — `sources` plus a pure
  `ingest(state, chunk)` reducer; `createLineBuffer` keeps the last N
  lines per stream.
- `InteractiveBlock`: `BlockDef` plus a pure `reduce(state, input)`.
  `driveSession` records any input source once; `verifyReplay` re-folds
  the log to prove determinism.
- Recording truth: OSC title banner (re-emitted every 5s) is the hint;
  `dist/casts/.recording.json` + PID-liveness `queryStatus` is the
  ground truth no terminal overwrite can fake.

## Notes

- No UI framework is required by the core SDK.
- No server persistence is assumed; add storage only when a real use case needs it.
- Keep block state JSON-friendly when it crosses process/agent boundaries.
