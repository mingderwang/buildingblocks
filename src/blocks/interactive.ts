/**
 * Interactive blocks: the app-specific half of the generic recorder.
 *
 * An `InteractiveBlock` adds a pure reducer to `BlockDef`: `reduce(state,
 * input)` folds one key into the next state. The block defines initial
 * state, rendering, and input handling — recording, replay, and
 * determinism checks live once in `src/replay/session.ts` and work for
 * every interactive block. (`BlockInput` is the human-side counterpart of
 * the agent-side `BlockStep`: keys in, actions out.)
 */
import type { BlockDef } from "./types.ts";

/** A single key/input event consumed by an interactive block reducer. */
export interface BlockInput {
  /** Key name: printable char, "enter", "backspace", "tab", "escape",
   *  "up" | "down" | "left" | "right", "ctrl+c", "ctrl+q". */
  readonly key: string;
}

/** A block with a pure reducer for interactive input (key -> next state). */
export interface InteractiveBlock<S> extends BlockDef<S> {
  /** Pure reducer: folds one input into the next state. */
  readonly reduce: (state: S, input: BlockInput) => S;
}

/**
 * Type guard for blocks that implement the `InteractiveBlock` reducer contract.
 *
 * Reads `reduce` through `Reflect.get`, never through `as` or a wider
 * parameter type: any layout-changing view of a registry-returned block
 * materializes a copy natively (scriptc SC6001) built from the source
 * layout, which drops `reduce` — unknown to `BlockDef` — while Node keeps
 * aliasing, so the guard lied under native builds. `Reflect.get` converts
 * nothing and behaves identically in both runtimes.
 */
export const isInteractiveBlock = <S>(
  block: BlockDef<S>,
): block is InteractiveBlock<S> =>
  typeof Reflect.get(block, "reduce") === "function";

const ESC = 27;

/**
 * Decode raw terminal bytes into key inputs. Pure (no TTY needed), so it is
 * unit-testable. A truncated escape sequence at a chunk boundary degrades
 * to "escape" — terminals flush complete sequences together, so this only
 * bites on adversarially split input.
 */
export const decodeKeys = (chunk: Buffer): BlockInput[] => {
  const text = chunk.toString("utf8");
  const inputs: BlockInput[] = [];
  let i = 0;
  while (i < text.length) {
    const code = text.charCodeAt(i);
    if (code === ESC && text[i + 1] === "[") {
      const tag = text[i + 2] ?? "";
      const arrow =
        tag === "A"
          ? "up"
          : tag === "B"
            ? "down"
            : tag === "C"
              ? "right"
              : tag === "D"
                ? "left"
                : "";
      if (arrow !== "") {
        inputs.push({ key: arrow });
        i += 3;
        continue;
      }
      inputs.push({ key: "escape" });
      i += 1;
      continue;
    }
    if (code === 13 || code === 10) inputs.push({ key: "enter" });
    else if (code === 127) inputs.push({ key: "backspace" });
    else if (code === 9) inputs.push({ key: "tab" });
    else if (code === 3) inputs.push({ key: "ctrl+c" });
    else if (code === 17) inputs.push({ key: "ctrl+q" });
    else if (code === 27) inputs.push({ key: "escape" });
    else inputs.push({ key: text[i] ?? "" });
    i += 1;
  }
  return inputs.filter((input) => input.key !== "");
};
