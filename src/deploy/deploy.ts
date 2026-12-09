import type { BlockDef } from "../blocks/types.ts";

/** Pure deploy command plan for a block entrypoint (no spawning/side effects). */
export interface DeployPlan {
  /** Run the TUI under Node 24+: `node <entry>`. */
  readonly runCommand: string;
  /** Register the running app as an MCP server for other LLMs. */
  readonly mcpCommand: string;
  /** Optional native compile via scriptc. */
  readonly nativeBuildCommand: string;
  /** Output binary path used by MCP/native commands. */
  readonly binary: string;
}

/** Builds deploy commands for a block without executing anything. */
export const deployBlock = <S>(
  block: BlockDef<S>,
  opts: { readonly entry: string; readonly outDir?: string },
): DeployPlan => {
  const outDir = opts.outDir ?? "dist/apps";
  const binary = `${outDir}/${block.name}`;
  return {
    runCommand: `node ${opts.entry}`,
    mcpCommand: `fx mcp add ${block.name} -- ${binary} mcp`,
    nativeBuildCommand: `npx scriptc build ${opts.entry} -o ${binary}`,
    binary,
  };
};
