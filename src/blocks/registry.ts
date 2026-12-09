import { Effect, Schema } from "effect";
import type { BlockDef } from "./types.ts";

export class DuplicateBlockError extends Schema.TaggedError<DuplicateBlockError>()(
  "DuplicateBlockError",
  { name: Schema.String },
) {}

export class UnknownBlockError extends Schema.TaggedError<UnknownBlockError>()(
  "UnknownBlockError",
  { name: Schema.String },
) {}

export interface BlockRegistry {
  readonly register: <S>(block: BlockDef<S>) => Effect.Effect<void, DuplicateBlockError>;
  readonly get: (name: string) => Effect.Effect<BlockDef<unknown>, UnknownBlockError>;
  readonly list: () => Effect.Effect<readonly string[]>;
  readonly clear: () => Effect.Effect<void>;
}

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
