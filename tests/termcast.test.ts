import { describe, expect, test } from "bun:test";
import {
  clearStatusFile,
  defaultRecordPath,
  isPidAlive,
  isStopKey,
  queryStatus,
  readStatusFile,
  safeTitle,
  writeStatusFile,
  parseTermCast,
  pickNewest,
  playTermCast,
  serializeTermCast,
  STOP_KEY,
  type TermCast,
} from "../src/replay/termcast.ts";

const cast: TermCast = {
  header: {
    version: 2,
    width: 80,
    height: 24,
    timestamp: 1700000000,
    title: "demo",
    env: { TERM: "xterm" },
  },
  events: [
    { atSec: 0.5, type: "o", data: "hello\n" },
    { atSec: 1.0, type: "i", data: "x" },
    { atSec: 1.5, type: "o", data: "world\n" },
  ],
};

describe("termcast", () => {
  test("safeTitle strips control bytes, keeps symbols", () => {
    expect(safeTitle("● recording a.cast")).toBe("● recording a.cast");
    expect(safeTitle("a\x1bb]2;evil\x07c")).toBe("ab]2;evilc");
  });

  test("stop key matches only the hotkey byte", () => {
    expect(STOP_KEY.charCodeAt(0)).toBe(17);
    expect(isStopKey(Buffer.from([17]))).toBe(true);
    expect(isStopKey(Buffer.from("abc\x11def"))).toBe(true);
    expect(isStopKey(Buffer.from([3]))).toBe(false);
    expect(isStopKey("plain text")).toBe(false);
  });

  test("default path is timestamped under dist/casts", () => {
    const path = defaultRecordPath(new Date("2026-12-09T10:20:30.000Z"));
    expect(path).toBe("dist/casts/session-20261209T102030.cast");
  });

  test("pickNewest selects latest mtime", () => {
    expect(
      pickNewest([
        { path: "a.cast", mtimeMs: 2 },
        { path: "b.cast", mtimeMs: 5 },
        { path: "c.cast", mtimeMs: 3 },
      ]),
    ).toBe("b.cast");
    expect(pickNewest([])).toBeUndefined();
  });

  test("v2 serialize/parse round-trips, input events preserved", () => {
    expect(parseTermCast(serializeTermCast(cast))).toEqual(cast);
  });

  test("parse rejects bad headers and bad events", () => {
    expect(() => parseTermCast("")).toThrow();
    expect(() => parseTermCast(`{"version":1}\n`)).toThrow();
    expect(() =>
      parseTermCast(`{"version":2}\n[1.0,"x","oops"]\n`),
    ).toThrow();
  });

  test("play writes output events only, in order", async () => {
    const written: string[] = [];
    await playTermCast(cast, {
      speed: 1000,
      write: (d) => {
        written.push(d);
      },
    });
    expect(written).toEqual(["hello\n", "world\n"]);
  });

  test("play honors shouldStop", async () => {
    let calls = 0;
    await playTermCast(cast, {
      speed: 1000,
      write: () => {},
      shouldStop: () => {
        calls += 1;
        return calls > 1;
      },
    });
    expect(calls).toBe(2);
  });

  test("status file round-trips, detects live and dead recorders", async () => {
    const { mkdtemp } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "termcast-status-"));
    expect(await queryStatus(dir)).toEqual({ active: false, stale: false });
    await writeStatusFile(
      { pid: process.pid, path: "a.cast", startedAt: "t", command: "sh" },
      dir,
    );
    expect(isPidAlive(process.pid)).toBe(true);
    const live = await queryStatus(dir);
    expect(live.active).toBe(true);
    expect(live.status?.path).toBe("a.cast");
    await writeStatusFile(
      {
        pid: 2147483647,
        path: "a.cast",
        startedAt: "t",
        command: "sh",
      },
      dir,
    );
    expect(isPidAlive(2147483647)).toBe(false);
    expect(await queryStatus(dir)).toEqual({ active: false, stale: true });
    expect(await readStatusFile(dir)).toBeUndefined();
    await clearStatusFile(dir);
  });
});
