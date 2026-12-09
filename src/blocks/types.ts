/** Core block types. Pure — no `tui` import so Bun tests never need Node 24. */

export const AgentVisibility = {
  Default: "default",
  Secret: "secret",
  Hidden: "hidden",
} as const;

export type AgentVisibility =
  (typeof AgentVisibility)[keyof typeof AgentVisibility];

export interface BlockDef<S> {
  readonly name: string;
  readonly initialState: S;
  /** Deterministic render for agents: same state -> same lines. */
  readonly toLines: (state: S) => readonly string[];
  readonly visibility?: AgentVisibility;
}

export interface BlockStep {
  readonly ref: string;
  readonly action: string;
  readonly args?: readonly string[];
}

export interface AllowPolicy {
  readonly allowRefs?: readonly string[];
  readonly denyRefs?: readonly string[];
}
