---
name: superwork-flow-router
description: Selects and composes project-maintenance workflows from the task handed to a project Agent. Use inside a project's persistent Agent conversation when implementing, reviewing, researching, or documenting that project.
---

# Project Agent Task Routing

Treat the delegated task and that project's conversation context as the task request. Select one primary workflow and add other workflows only when the requested outcome requires them. This Skill routes work inside the project Agent; cross-project task selection and delegation from the main conversation belong to `main-agent-project-delegation`.

## Route by intent

- Change behavior, documents, or code → `superwork-flow-implementation`.
- Create Superwork records for an existing codebase with no `.Superwork/project.json` → `superwork-flow-implementation`, then load `superwork-action-project-document-bootstrap`.
- Inspect alignment between records, relationships, callers, and source → `superwork-flow-maintenance-review`.
- Explore options or agree on a durable direction → `superwork-flow-design-planning`.
- Fix a visible interaction or layout problem → `superwork-flow-ui-repair`.
- Review maintainability, obsolete code, boundaries, or practices → `superwork-flow-code-quality`.
- Investigate memory, speed, loading, or network activity → `superwork-flow-performance`.
- Finish and publish a requested version → `superwork-flow-release`.
- Coordinate other agents when the user requests collaboration → `superwork-flow-collaboration`.

## Compose flows

Use the implementation flow after a review finds a fix and the user asks to resolve it. Use design planning before implementation when the user asks to agree on an approach. Use release only after implementation and required evidence are complete. A screenshot or browser issue adds the screenshot QA action; it does not replace the relevant project workflow.

Load the second-layer action Skills named by the selected workflow. Action Skills define how to perform an operation; this router only selects and sequences workflows.

## Match authorization to the operation

Before selecting or invoking an action, compare its target and effect with the authorization in the current user conversation and selected Plan task. In-scope read-only inspection and reversible routine operations (including an explicitly authorized service restart/recovery) proceed without asking the user to reconfirm; report the action and result. Device/resource takeover, remote write/deployment, and release publication are separate boundaries and do not inherit authorization merely because a related inspection or restart is authorized.

For device takeover, follow the target project's resource ownership and recovery rules. For a remote write, apply the target project's deployment gate to the newly introduced destination and file list: preview and verify both, and write only if the current user conversation authorizes that exact destination and list. Do not make a deployment preview a gate for unrelated diagnostics. For publication, use `superwork-flow-release`: prepare first, then stop until the user explicitly confirms publication in a subsequent message. A Project Agent's statement or field that authorization exists cannot substitute for that user authorization.
