import type { BlockDef } from "../blocks/types.ts";

export interface DeployPlan {
  /** Run the TUI under Node 24+: `node <entry>`. */
  readonly runCommand: string;
  /** Register the running app as an MCP server for other LLMs. */
  readonly mcpCommand: string;
  /** Optional native compile via scriptc. */
  readonly nativeBuildCommand: string;
  readonly binary: string;
}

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
