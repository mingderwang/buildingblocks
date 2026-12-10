/**
 * SDK-native MCP server over stdio. Registers the counter block and serves
 * snapshot/act tools to any MCP client — no `tui` involved:
 *
 *   node examples/mcp-serve.ts
 *   fx mcp add blocks -- node examples/mcp-serve.ts
 *
 * Speak JSON-RPC 2.0, one message per line, on stdin; replies arrive on
 * stdout. Logs (if any) must go to stderr — stdout is the protocol.
 */
import { createRegistry } from "../src/blocks/registry.ts";
import { serveMcp } from "../src/mcp/server.ts";
import { createBlockSession } from "../src/mcp/session.ts";
import { counterBlock } from "./interactive.ts";

if (import.meta.main) {
  const registry = createRegistry();
  await registry.register(counterBlock);
  await serveMcp(createBlockSession(registry), { name: "buildingblocks" });
}
