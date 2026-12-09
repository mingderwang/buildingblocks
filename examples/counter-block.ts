import type { BlockDef } from "../src/index.ts";

export interface CounterState {
  readonly count: number;
}

export const counterBlock: BlockDef<CounterState> = {
  name: "counter",
  initialState: { count: 0 },
  toLines: (state) => [
    `counter`,
    `  count: ${state.count}`,
    ``,
    `keys: [+] increment  [-] decrement  [r] reset  [q] quit`,
  ],
};

export const increment = (state: CounterState, by = 1): CounterState => ({
  count: state.count + by,
});

export const decrement = (state: CounterState, by = 1): CounterState => ({
  count: state.count - by,
});

export const reset = (): CounterState => counterBlock.initialState;
