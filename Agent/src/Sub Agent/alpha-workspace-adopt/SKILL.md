---
name: alpha-workspace-adopt
description: Assess and onboard an existing codebase into Alpha Workspace by grounding proposed Features, Environment and Domain boundaries, interfaces, source ownership, and test ownership in repository evidence and user confirmation.
---

# Alpha Workspace Adopt

## Interface

**Name:** `alpha-workspace-adopt`

**Role:** Sub Agent. Executes approved adoption work for a selected Main Alpha Workspace Project; Main routes the request, gathers user decisions, and performs final acceptance.

**Input:** Existing repository identifier, explicit Main scope, adoption goal, available runtime/test evidence, and user-approved authority to initialize or update project records.

**Output:** Confirmed adoption map; initialized or updated Alpha Workspace records through MCP; direct Feature/Interface source claims and test claims where evidence supports them; validation warnings and unresolved items.

## Workflow

1. Confirm the existing repository and adoption scope. Work only on `target=main`; Demo is owned by Demo Agent and is never silently included.
2. Inspect the repository to inventory runtime entrypoints, dependencies, communication boundaries, startup commands, public/agent-callable interfaces, implementation files, tests, and existing behavior. Use the project’s documented commands and observable evidence when available. Label every statement as verified, inferred, or unknown.
   - For a repository spanning several Environments/Domains, follow `alpha-workspace-flow`'s long-context rule: first build a shared inventory, then delegate independent source/test/operational scans only when permitted. Keep each record/file assigned once, and have Main reconcile evidence before proposing a unified model.
3. Draft the external Project summary and minimum Environment/Domain/Aspect boundaries. Derive current Features from observed behavior; do not convert every directory, function, or file into a Feature. Identify interfaces and cross-Domain contracts explicitly.
4. Present the proposed summary, structure, current Features, Interfaces, and ownership plan to the user. Do not initialize or rewrite Alpha Workspace records until the user confirms this adoption map.
5. If the repository is not registered, check that its existing directory is a direct child of the configured projects root. After confirmation, call Alpha Workspace MCP `project` with `action="initialize"`, the directory name, confirmed display name, and confirmed summary. This creates only the minimal Project record; it does not invent Environments, Features, or ownership.
6. If MCP reports an existing registration, read and extend it instead of reinitializing. Never edit `.Alpha_Workspace/project.json` directly. If the repository is outside the configured projects root, report that current MCP boundary; do not copy it or widen server access implicitly.
7. Through MCP, add the confirmed Environment overview and Domain/Aspect/Feature/Interface records. Link only existing source and test files. Every source file claim must use a server-computed SHA-256 and complete, non-overlapping, positive line ranges owned directly by a current Feature or Interface. Link tests only when the test identity and its code range can be verified.
8. Validate with MCP `status`; resolve warnings supported by evidence. Do not invent behavior or ownership merely to force a clean status. Return any unresolved warning with the evidence needed to close it.

## Boundaries

- This Skill adopts existing code; use `alpha-workspace-create` for a genuinely new product idea and `alpha-workspace-explain` for read-only questions about a registered project.
- User confirmation is required for the inferred Project summary, responsibilities, and Feature set before creating the initial project record or committing structural assumptions through MCP.
- The `project(action="initialize")` MCP operation is Main-only and refuses to overwrite or take over an existing non-empty `.Alpha_Workspace` directory.
- Do not send a whole repository dump to one Agent. Subtasks return path-level evidence and uncertainty; Main owns user confirmation and all structural decisions.
- Alpha versions have no backward-compatibility obligation. Do not add automatic schema adapters for old Alpha records.
- No code refactor, test execution, commit, tag, or push is implied by documentation adoption.
