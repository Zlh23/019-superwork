---
name: alpha-workspace-explain
description: Explain how a selected, registered Alpha Workspace project is used by combining its project purpose, Environment startup and dependency records, relevant Features and interfaces through MCP. Read-only.
---

# Alpha Workspace Explain

## Interface

**Name:** `alpha-workspace-explain`

**Role:** Sub Agent. Performs the read-only project guide; Main routes the question and delivers the concise user-facing result.

**Input:** Explicit registered `project`, explicit `target` (`main` or `demo`), and the user's question about the project's purpose, startup, or usage.

**Output:** A concise, evidence-based explanation with startup steps, relevant workflow/interfaces, exact Alpha Workspace paths, and warnings or missing information.

## Workflow

1. If `project` or `target` is missing, ask which registered project and scope the user means. Never infer them from this Skill's host.
2. Call the target project's MCP `status` and `search` first. Use `alpha-workspace-context` for model interpretation; do not read every Feature or source file by default.
3. Read only the Project summary, relevant Environment overview fields (`description`, `dependencies`, `communication`, `startup`), and Features/Interfaces selected by the question.
4. For “what is this project / how do I use it?”, summarize its external purpose, prerequisites, exact startup commands, access address, and the main user workflow. Distinguish facts in MCP records from reasonable inferences and state when the records omit a step.
5. Keep `main` and `demo` scoped independently. Do not claim a Demo capability is part of Main or vice versa.
6. Return relevant MCP paths and `state.warnings`. This Skill never writes project records, source, or configuration.

## Startup record completeness

- Use MCP `search` to find the Project summary. Use Environment `list` to identify the target's Environments, then `read` each relevant Environment and inspect `overview.description`, `dependencies`, `communication`, and `startup`.
- After every search, inspect `retrievalMode` and retrieval diagnostics. Exact names and paths remain useful in keyword mode, but a natural-language miss is not evidence that a capability is absent; retry with a known name/path and disclose when semantic retrieval is unavailable and search coverage is limited.
- Separate starting an Environment itself from its ability to control, start, or preview another service. A status light or service-control button is not the Environment's own startup command.
- For a project startup guide, list the required Environments separately and include only documented working directories, commands, prerequisites, and access addresses. If a field is missing, label that exact item “not recorded in Alpha Workspace”; do not infer commands or addresses from a package/framework name or control description.
- If a required Environment has no self-start instructions, explain which other documented steps are known, identify the missing Environment field, and mark the startup guide incomplete. Do not substitute another service's startup instructions.

## Boundaries

- Use `alpha-workspace-adopt` when the codebase is not registered or its actual behavior must be reverse-engineered into Alpha Workspace records.
- Do not treat repository README text, source layout, or package names as authoritative product behavior when MCP records disagree; report the discrepancy.
- Do not start services or change the repository. Give the documented commands unless the user separately requests execution.
