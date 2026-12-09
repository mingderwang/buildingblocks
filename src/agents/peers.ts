import { Effect, Schema } from "effect";
import type { BlockStep } from "../blocks/types.ts";

/** Snapshot payload returned by a peer agent. */
export interface PeerSnapshot {
  readonly block: string;
  readonly lines: readonly string[];
  readonly state: unknown;
}

/** Result of applying one or more actions on a peer agent. */
export interface PeerActResult {
  readonly changed: boolean;
  readonly lines: readonly string[];
}

/** Minimal peer interface used by agent-to-agent calls. */
export interface Peer {
  /** Returns the peer's current block snapshot. */
  readonly snapshot: () => Promise<PeerSnapshot>;
  /** Applies action steps to the peer and returns the resulting view. */
  readonly act: (steps: readonly BlockStep[]) => Promise<PeerActResult>;
}

/** Typed error for peer call failures (timeout/transport/remote). */
export class PeerError extends Schema.TaggedError<PeerError>()("PeerError", {
  peer: Schema.String,
  reason: Schema.String,
}) {}

const withTimeout = <A>(promise: () => Promise<A>, ms: number, peer: string) =>
  Effect.tryPromise({
    try: () =>
      Promise.race([
        promise(),
        new Promise<A>((_, reject) => {
          setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
        }),
      ]),
    catch: (cause) =>
      new PeerError({
        peer,
        reason: cause instanceof Error ? cause.message : String(cause),
      }),
  });

/** Snapshots a peer agent with a bounded timeout. Retries once on failure. */
export const snapshotPeer = (
  peerName: string,
  peer: Peer,
  opts?: { readonly timeoutMs?: number },
): Effect.Effect<PeerSnapshot, PeerError> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return Effect.retry(withTimeout(() => peer.snapshot(), timeoutMs, peerName), { times: 1 });
};

/** Applies action steps to a peer agent with a bounded timeout. Retries once on failure. */
export const actOnPeer = (
  peerName: string,
  peer: Peer,
  steps: readonly BlockStep[],
  opts?: { readonly timeoutMs?: number },
): Effect.Effect<PeerActResult, PeerError> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return Effect.retry(withTimeout(() => peer.act(steps), timeoutMs, peerName), { times: 1 });
};
