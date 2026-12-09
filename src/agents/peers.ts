import { Effect, Schema } from "effect";
import type { BlockStep } from "../blocks/types.ts";

export interface PeerSnapshot {
  readonly block: string;
  readonly lines: readonly string[];
  readonly state: unknown;
}

export interface PeerActResult {
  readonly changed: boolean;
  readonly lines: readonly string[];
}

export interface Peer {
  readonly snapshot: () => Promise<PeerSnapshot>;
  readonly act: (steps: readonly BlockStep[]) => Promise<PeerActResult>;
}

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

/** Snapshot a peer agent with a bounded timeout. Retries once on failure. */
export const snapshotPeer = (
  peerName: string,
  peer: Peer,
  opts?: { readonly timeoutMs?: number },
): Effect.Effect<PeerSnapshot, PeerError> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return Effect.retry(withTimeout(() => peer.snapshot(), timeoutMs, peerName), { times: 1 });
};

export const actOnPeer = (
  peerName: string,
  peer: Peer,
  steps: readonly BlockStep[],
  opts?: { readonly timeoutMs?: number },
): Effect.Effect<PeerActResult, PeerError> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return Effect.retry(withTimeout(() => peer.act(steps), timeoutMs, peerName), { times: 1 });
};
