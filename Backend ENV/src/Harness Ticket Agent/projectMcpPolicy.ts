/** Tool names exposed by the isolated project MCP for the Harness Ticket Agent. */
export const TICKET_AGENT_PROJECT_MCP_TOOL_ALIASES = {
  ticket_project_state: "state",
  ticket_project_search: "search",
  ticket_project_read_document: "read_document",
  ticket_project_read_source: "read_source",
  ticket_project_write_source: "write_source",
  ticket_project_run_check: "run_check",
  ticket_project_aspect: "aspect",
  ticket_project_domain: "domain",
  ticket_project_source_ownership: "source_ownership",
  ticket_project_test_ownership: "test_ownership",
} as const;

export const TICKET_AGENT_PROJECT_MCP_TOOL_NAMES = new Set(Object.keys(TICKET_AGENT_PROJECT_MCP_TOOL_ALIASES));

export const TICKET_AGENT_RELEASE_PROJECT_MCP_TOOL_ALIASES = {
  ticket_project_version_history: "version_history",
  ticket_project_release_metadata: "release_metadata",
} as const;

export const TICKET_AGENT_RELEASE_PROJECT_MCP_TOOL_NAMES = new Set([
  ...TICKET_AGENT_PROJECT_MCP_TOOL_NAMES,
  ...Object.keys(TICKET_AGENT_RELEASE_PROJECT_MCP_TOOL_ALIASES),
]);

export function ticketAgentProjectMcpTarget(name: string, release = false) {
  const aliases = release
    ? { ...TICKET_AGENT_PROJECT_MCP_TOOL_ALIASES, ...TICKET_AGENT_RELEASE_PROJECT_MCP_TOOL_ALIASES }
    : TICKET_AGENT_PROJECT_MCP_TOOL_ALIASES;
  return Object.entries(aliases).find(([, target]) => target === name)?.[0];
}
