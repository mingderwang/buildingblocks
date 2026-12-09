# Building-Block SDK for AI Agents — Design

Small, agent-first SDK. Blocks are pure data with deterministic rendering, so agents can construct, inspect, test, and compose them without a UI runtime.

## Goals

1. Blocks are pure and deterministic (`toLines(state)`).
2. Blocks are addressable by name through a registry.
3. Agents can snapshot/act on peers through a small typed interface (timeout + retry).
4. Deploy plans are pure command builders (no spawning, no side effects).
5. Minimal surface: `effect` only.

## Structure

```text
src/
  blocks/types.ts      # BlockDef, visibility, step/policy types
  blocks/registry.ts   # in-memory registry (Effect, typed errors)
  agents/wrap.ts       # redaction + allow policy + command helpers
  agents/peers.ts      # peer snapshot/act with timeout/retry
  deploy/deploy.ts     # deploy command plan
  index.ts             # public exports
examples/
  counter.ts           # plain console example (no UI SDK)
```

## Core concepts

- `BlockDef<S>`: `{ name, initialState, toLines, visibility? }`. `toLines` is the agent contract.
- `AgentVisibility`: `default` / `secret` (redacted as `[redacted]`) / `hidden` (omitted).
- `createRegistry()`: local registry; callers own the instance (no global singleton).
- `allowStep(policy, step)`: explicit allow/deny by ref.
- `snapshotPeer` / `actOnPeer`: bounded peer calls returning typed `PeerError` on failure.
- `deployBlock(block, { entry })`: returns run/mcp/native command strings.

## Notes

- No UI framework is required by the core SDK.
- No server persistence is assumed; add storage only when a real use case needs it.
- Keep block state JSON-friendly when it crosses process/agent boundaries.
