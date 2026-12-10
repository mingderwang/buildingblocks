import { AgentVisibility, type AllowPolicy, type BlockDef, type BlockStep } from "../blocks/types.ts";

/** Raised when an agent action is blocked by an allow/deny policy. */
export class AgentDeniedError extends Error {
  readonly _tag = "AgentDeniedError";
  constructor(
    readonly ref: string,
    readonly reason: string,
  ) {
    super(`${ref} (${reason})`);
  }
}

/**
 * Renders agent-safe lines for a block state.
 * Hidden blocks return no lines; secret blocks return redacted placeholders.
 *
 * Takes the whole block: every caller already holds a full `BlockDef`, and
 * accepting a narrower pick would force a layout-converting narrowing at
 * each call (scriptc SC6001) for zero benefit.
 */
export const redactLines = <S>(
  block: BlockDef<S>,
  state: S,
): readonly string[] => {
  const visibility = block.visibility ?? AgentVisibility.Default;
  if (visibility === AgentVisibility.Hidden) return [];
  const lines = block.toLines(state);
  if (visibility === AgentVisibility.Secret) return lines.map(() => "[redacted]");
  return lines;
};

/** Validates a block step against an allow/deny policy; throws AgentDeniedError. */
export const allowStep = async (
  policy: AllowPolicy,
  step: BlockStep,
): Promise<void> => {
  if (policy.denyRefs?.includes(step.ref) === true) {
    throw new AgentDeniedError(step.ref, "denied by policy");
  }
  if (policy.allowRefs !== undefined && !policy.allowRefs.includes(step.ref)) {
    throw new AgentDeniedError(step.ref, "not in allow list");
  }
};

/** Builds an `fx mcp add` command for a deployed agent binary. Pure string builder. */
export const mcpAddCommand = (appName: string, bin: string): string =>
  `fx mcp add ${appName} -- ${bin} mcp`;

/** Returns the agent/MCP name for a block (currently the block name). */
export const agentNameFor = <S>(block: BlockDef<S>): string => block.name;
