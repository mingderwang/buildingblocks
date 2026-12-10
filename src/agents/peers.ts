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
export class PeerError extends Error {
  readonly _tag = "PeerError";
  constructor(
    readonly peer: string,
    readonly reason: string,
  ) {
    super(`${peer} (${reason})`);
  }
}

const withTimeout = async <A>(
  promise: () => Promise<A>,
  ms: number,
  peer: string,
): Promise<A> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise(),
      new Promise<A>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
      }),
    ]);
  } catch (cause: unknown) {
    throw new PeerError(
      peer,
      cause instanceof Error ? cause.message : String(cause),
    );
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

/** Runs once, then retries exactly once on failure. */
const withOneRetry = <A>(run: () => Promise<A>): Promise<A> =>
  run().catch(() => run());

/** Snapshots a peer agent with a bounded timeout. Retries once on failure. */
export const snapshotPeer = (
  peerName: string,
  peer: Peer,
  opts?: { readonly timeoutMs?: number },
): Promise<PeerSnapshot> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return withOneRetry(() => withTimeout(() => peer.snapshot(), timeoutMs, peerName));
};

/** Applies action steps to a peer agent with a bounded timeout. Retries once on failure. */
export const actOnPeer = (
  peerName: string,
  peer: Peer,
  steps: readonly BlockStep[],
  opts?: { readonly timeoutMs?: number },
): Promise<PeerActResult> => {
  const timeoutMs = opts?.timeoutMs ?? 5000;
  return withOneRetry(() => withTimeout(() => peer.act(steps), timeoutMs, peerName));
};
