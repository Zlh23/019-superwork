/** Tools exposed by the local Harness MCP profile. The external MCP stays unrestricted. */
export const HARNESS_MCP_TOOL_GROUPS = {
  reading: [
    "read_document",
    "read_source",
    "state",
    "search",
  ],
  ownership: [
    "source_ownership",
    "test_ownership",
  ],
} as const;

export const HARNESS_MCP_TOOL_NAMES = new Set<string>(Object.values(HARNESS_MCP_TOOL_GROUPS).flat());

export function harnessMcpAllowsTool(name: string) {
  return HARNESS_MCP_TOOL_NAMES.has(name);
}
