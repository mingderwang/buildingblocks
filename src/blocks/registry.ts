import type { BlockDef } from "./types.ts";

// NOTE: the block name lives in `blockName`, not `name`: scriptc (SC1090)
// rejects redeclaring Error's inherited `name` field, and stuffing data
// into `Error.name` corrupts stack headers. Messages carry detail only —
// the MCP server already prefixes `_tag` when formatting.
export class DuplicateBlockError extends Error {
  readonly _tag = "DuplicateBlockError";
  constructor(readonly blockName: string) {
    super(blockName);
  }
}

/** Raised when looking up a block name that is not registered. */
export class UnknownBlockError extends Error {
  readonly _tag = "UnknownBlockError";
  constructor(readonly blockName: string) {
    super(blockName);
  }
}

/** In-memory block registry with typed thrown errors. */
export interface BlockRegistry {
  /** Registers a block by name; throws DuplicateBlockError on duplicates. */
  readonly register: <S>(block: BlockDef<S>) => Promise<void>;
  /** Returns a registered block by name; throws UnknownBlockError. */
  readonly get: (name: string) => Promise<BlockDef<unknown>>;
  /** Lists registered block names in sorted order. */
  readonly list: () => Promise<readonly string[]>;
  /** Removes all registered blocks. */
  readonly clear: () => Promise<void>;
}

/** Creates an empty in-memory block registry. */
export const createRegistry = (): BlockRegistry => {
  const blocks = new Map<string, BlockDef<unknown>>();

  return {
    register: async <S>(block: BlockDef<S>): Promise<void> => {
      if (blocks.has(block.name)) throw new DuplicateBlockError(block.name);
      blocks.set(block.name, block as BlockDef<unknown>);
    },
    get: async (name: string): Promise<BlockDef<unknown>> => {
      const found = blocks.get(name);
      if (found === undefined) throw new UnknownBlockError(name);
      return found;
    },
    list: async (): Promise<readonly string[]> => [...blocks.keys()].sort(),
    clear: async (): Promise<void> => {
      blocks.clear();
    },
  };
};
