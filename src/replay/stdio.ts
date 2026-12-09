/**
 * Shared shape for real-session casts: timed raw stdio chunks plus the
 * command that produced them. This is the format `examples/stdio-record.ts`
 * writes; `examples/recplay.ts` also accepts it and renders it through a
 * line buffer, so either player plays either cast.
 */
import type { TermChunk } from "../blocks/term.ts";

export interface StdioCast {
  readonly version: 1;
  readonly title: string;
  readonly command: readonly string[];
  readonly chunks: readonly TermChunk[];
  readonly finalLines: readonly string[];
}

export const serializeStdioCast = (cast: StdioCast): string =>
  JSON.stringify(cast, null, 2);

export const parseStdioCast = (json: string): StdioCast => {
  const parsed: unknown = JSON.parse(json);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { version?: unknown }).version !== 1 ||
    typeof (parsed as { title?: unknown }).title !== "string" ||
    !Array.isArray((parsed as { command?: unknown }).command) ||
    !Array.isArray((parsed as { chunks?: unknown }).chunks) ||
    !Array.isArray((parsed as { finalLines?: unknown }).finalLines)
  ) {
    throw new Error("not a v1 stdio cast file");
  }
  return parsed as StdioCast;
};
