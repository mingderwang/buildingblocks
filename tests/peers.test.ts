import { describe, expect, test } from "bun:test";
import { Effect } from "effect";
import { PeerError, actOnPeer, snapshotPeer, type Peer } from "../src/agents/peers.ts";

const okPeer: Peer = {
  snapshot: async () => ({ block: "counter", lines: ["Count: 0"], state: { count: 0 } }),
  act: async (steps) => ({ changed: steps.length > 0, lines: ["Count: 1"] }),
};

const hangingPeer: Peer = {
  snapshot: () => new Promise(() => {}),
  act: () => new Promise(() => {}),
};

describe("peers", () => {
  test("snapshot + act round-trip", async () => {
    const snap = await Effect.runPromise(snapshotPeer("counter", okPeer));
    expect(snap.lines).toEqual(["Count: 0"]);
    const result = await Effect.runPromise(
      actOnPeer("counter", okPeer, [{ ref: "Counter", action: "increment" }]),
    );
    expect(result.changed).toBe(true);
  });

  test("timeout maps to typed PeerError", async () => {
    const err = await Effect.runPromise(
      Effect.flip(snapshotPeer("slow", hangingPeer, { timeoutMs: 10 })),
    );
    expect(err).toBeInstanceOf(PeerError);
    expect((err as PeerError).peer).toBe("slow");
  });
});
