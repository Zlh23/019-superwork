---
name: superwork-flow-router
description: Selects and composes Superwork project workflows from the user's conversational request. Use for a documented Superwork repository or when the user asks to document an existing codebase that has no .Superwork project yet.
---

# Superwork Task Routing

Treat the user's current message and conversation context as the task request. Select one primary workflow and add other workflows only when the requested outcome requires them. Do not turn a discussion or design request into implementation unless the user authorizes implementation.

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
