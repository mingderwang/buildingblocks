/** Core block types. Pure — no `tui` import so Bun tests never need Node 24. */

/** Visibility level for agent-facing block rendering. */
export const AgentVisibility = {
  /** Render lines normally. */
  Default: "default",
  /** Render line count/shape but redact content. */
  Secret: "secret",
  /** Omit lines entirely from agent snapshots. */
  Hidden: "hidden",
} as const;

/** Union of supported agent visibility values. */
export type AgentVisibility =
  (typeof AgentVisibility)[keyof typeof AgentVisibility];

/**
 * A deterministic, agent-addressable UI/data block.
 *
 * @typeParam S - Block state type.
 */
export interface BlockDef<S> {
  /** Stable block name used in registries and agent routing. */
  readonly name: string;
  /** Initial state before any input/reducer step is applied. */
  readonly initialState: S;
  /** Deterministic render for agents: same state -> same lines. */
  readonly toLines: (state: S) => readonly string[];
  /** Controls how `toLines` output is exposed to agents. */
  readonly visibility?: AgentVisibility;
}

/** Agent action request targeting a named block ref. */
export interface BlockStep {
  /** Target block/ref name. */
  readonly ref: string;
  /** Action name to perform. */
  readonly action: string;
  /** Optional string arguments for the action. */
  readonly args?: readonly string[];
}

/** Allow/deny policy for agent actions. */
export interface AllowPolicy {
  /** If set, only these refs may be acted on. */
  readonly allowRefs?: readonly string[];
  /** Refs that are always denied (takes precedence). */
  readonly denyRefs?: readonly string[];
}
