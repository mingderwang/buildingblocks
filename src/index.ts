export type { BlockDef, BlockStep, AllowPolicy, AgentVisibility } from "./blocks/types.ts";
export { AgentVisibility as AgentVisibilityValue } from "./blocks/types.ts";
export { createRegistry, DuplicateBlockError, UnknownBlockError } from "./blocks/registry.ts";
export type { BlockRegistry } from "./blocks/registry.ts";
export { redactLines, allowStep, mcpAddCommand, agentNameFor, AgentDeniedError } from "./agents/wrap.ts";
export { snapshotPeer, actOnPeer, PeerError } from "./agents/peers.ts";
export type { Peer, PeerSnapshot, PeerActResult } from "./agents/peers.ts";
export { deployBlock } from "./deploy/deploy.ts";
export type { DeployPlan } from "./deploy/deploy.ts";
