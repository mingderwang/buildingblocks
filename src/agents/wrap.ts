import { Effect, Schema } from "effect";
import { AgentVisibility, type AllowPolicy, type BlockDef, type BlockStep } from "../blocks/types.ts";

export class AgentDeniedError extends Schema.TaggedError<AgentDeniedError>()(
  "AgentDeniedError",
  { ref: Schema.String, reason: Schema.String },
) {}

/** Agent-safe lines: secret redacts, hidden omits. */
export const redactLines = <S>(
  block: Pick<BlockDef<S>, "toLines" | "visibility">,
  state: S,
): readonly string[] => {
  const visibility = block.visibility ?? AgentVisibility.Default;
  if (visibility === AgentVisibility.Hidden) return [];
  const lines = block.toLines(state);
  if (visibility === AgentVisibility.Secret) return lines.map(() => "[redacted]");
  return lines;
};

export const allowStep = (
  policy: AllowPolicy,
  step: BlockStep,
): Effect.Effect<void, AgentDeniedError> => {
  if (policy.denyRefs?.includes(step.ref) === true) {
    return Effect.fail(new AgentDeniedError({ ref: step.ref, reason: "denied by policy" }));
  }
  if (policy.allowRefs !== undefined && !policy.allowRefs.includes(step.ref)) {
    return Effect.fail(new AgentDeniedError({ ref: step.ref, reason: "not in allow list" }));
  }
  return Effect.void;
};

/** MCP registration command for a deployed agent binary. Pure string builder. */
export const mcpAddCommand = (appName: string, bin: string): string =>
  `fx mcp add ${appName} -- ${bin} mcp`;

export const agentNameFor = <S>(block: BlockDef<S>): string => block.name;
