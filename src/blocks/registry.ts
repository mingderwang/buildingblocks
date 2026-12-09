import { Effect, Schema } from "effect";
import type { BlockDef } from "./types.ts";

/** Raised when registering a block name that already exists. */
export class DuplicateBlockError extends Schema.TaggedError<DuplicateBlockError>()(
  "DuplicateBlockError",
  { name: Schema.String },
) {}

/** Raised when looking up a block name that is not registered. */
export class UnknownBlockError extends Schema.TaggedError<UnknownBlockError>()(
  "UnknownBlockError",
  { name: Schema.String },
) {}

/** In-memory block registry with typed Effect errors. */
export interface BlockRegistry {
  /** Registers a block by name; fails on duplicates. */
  readonly register: <S>(block: BlockDef<S>) => Effect.Effect<void, DuplicateBlockError>;
  /** Returns a registered block by name. */
  readonly get: (name: string) => Effect.Effect<BlockDef<unknown>, UnknownBlockError>;
  /** Lists registered block names in sorted order. */
  readonly list: () => Effect.Effect<readonly string[]>;
  /** Removes all registered blocks. */
  readonly clear: () => Effect.Effect<void>;
}

/** Creates an empty in-memory block registry. */
export const createRegistry = (): BlockRegistry => {
  const blocks = new Map<string, BlockDef<unknown>>();

  return {
    register: <S>(block: BlockDef<S>) =>
      blocks.has(block.name)
        ? Effect.fail(new DuplicateBlockError({ name: block.name }))
        : Effect.sync(() => {
            blocks.set(block.name, block as BlockDef<unknown>);
          }),
    get: (name: string) => {
      const found = blocks.get(name);
      return found === undefined
        ? Effect.fail(new UnknownBlockError({ name }))
        : Effect.succeed(found);
    },
    list: () => Effect.succeed([...blocks.keys()].sort()),
    clear: () => Effect.succeed(blocks.clear()),
  };
};
