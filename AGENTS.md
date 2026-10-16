# Agent rules

## Project document data: MCP only

`_docs/project.json` is the authoritative project document store. Agents must use the Backend MCP server for all reads and all changes to its project-owned data.

- Connect to the `alpha-workspace` Streamable HTTP server at `http://127.0.0.1:9765/mcp`.
- Use `status` to read project warnings, plus the four action-based tools `environment`, `domain`, `aspect`, and `source_ownership`; always pass the explicit project directory name. Use `action` to select list/read/create/update/delete; `aspect` also supports `search`, and `environment` supports `configure` for the per-project `versionLabel`.
- Use `Environment.Domain.Aspect` as the hierarchy `path`; do not pass separate environment/domain/aspect ID fields. Aspect identity is its visible name in the `aspect` property.
- Read back the affected data through MCP after a mutation and inspect the returned validation result.
- Never edit `_docs/project.json` directly with an editor, shell, script, formatter, or generated patch. This includes bulk migrations and feature-content changes. Do not silently fall back to direct JSON edits when MCP is unavailable.
- If the MCP server or required tool is unavailable, report the blocker to the task owner and stop project-data mutations. The owner can restore the Backend service or extend the MCP API.
- Code, tests, specs, OpenAPI, package metadata, and isolated test fixtures are not project data and may be edited normally within task scope. When changing the project-data schema, update code and MCP validation first, then migrate the live project through MCP.
- Feature writes must include both `summary` and `descriptionMarkdown`; do not discard either field.

Inspecting implementation code to understand behavior is allowed. It does not authorize editing the authoritative project data outside MCP.
