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
