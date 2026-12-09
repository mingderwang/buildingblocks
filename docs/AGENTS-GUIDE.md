# Agent guide: use the blocks, be a block

This SDK is written for you, the coding agent, not for a human at a keyboard.
Humans read screens; you read `toLines`.

## Discover

1. `registry.list()` gives block names.
2. `registry.get(name)` gives the `BlockDef`: `initialState` plus `toLines`.
3. Render mentally: call `toLines(state)` yourself — no terminal needed.
   Deterministic means your diff of two states is the truth, not a guess.

## Drive a running block

1. `snapshotPeer(name, peer)` → `{ block, lines, state }`. Secrets already
   read `"[redacted]"`; hidden blocks return no lines. Never ask for the raw
   value behind a redaction — it is not available by design.
2. Map what you want onto steps: `[{ ref, action, args }]`, one per control.
3. `actOnPeer(name, peer, steps)` → `{ changed, lines }`. If a step was
   denied you get `AgentDeniedError` with a reason, not a silent no-op.
4. Re-`toLines` (or re-snapshot) to confirm the new state before claiming
   the change worked.

## Respond to another LLM

You are the peer when someone calls your `snapshot`/`act` (wired by
`agentServer` in a TUI app such as `examples/fx-ticker.ts`). Keep your `view` a pure function of
state, gate destructive refs in `allow`, and mark sensitive components
`secret` so your screen text stays yours while remaining drivable.

## Deploy yourself as a new agent

1. Define the `BlockDef` and register it.
2. `deployBlock(block, { entry })` gives the three commands.
3. Run the entry under Node 24+, optionally compile with `scriptc`.
4. Run the `mcpCommand` so other LLMs can `snapshot`/`act` you by name.

## Record and replay yourself

1. Make your app an `InteractiveBlock`: `toLines` plus a pure
   `reduce(state, input)`. Recording then comes free — `driveSession`
   folds key input into states and logs the timed actions.
2. `play` re-folds your log and checks the final state. If it reports
   MISMATCH, your reducer is not deterministic — fix the reducer, not
   the log. Time, randomness, and I/O do not belong in `reduce` either.
3. Feed terminal output through a `TermBlock` (`createLineBuffer`):
   stdout/stderr/stdin become inspectable `[out]/[err]/[in]` lines
   instead of opaque bytes.
4. Recording status: the window title is a hint and anything can
   overwrite it. Trust `termcast.ts status` (PID-verified lockfile),
   not the title.

## Rules you must not break

- Same state, same lines. Never put time, randomness, or I/O inside `toLines`.
- Never leak a `secret` value into logs, snapshots, or commit messages.
- `allowStep` default-deny: unknown refs stay denied unless allowlisted.
- Peer calls time out at 5s and retry once — treat `PeerError` as
  "peer down or too slow", not as your logic failing.
