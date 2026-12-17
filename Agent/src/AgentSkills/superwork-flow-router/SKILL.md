---
name: superwork-flow-router
description: Resumes an existing Superwork project in a new conversation and selects and composes project-maintenance workflows for an external Agent using a project's task records as shared context.
---

# Project Task Workflow Routing

Read the selected project's current Plan task through Superwork MCP and treat its title, details, acceptance criteria, related records, test targets, and evidence as shared task context. Select one primary workflow and add other workflows only when the requested outcome requires them. This Skill helps an external Agent work with the project's records; the project does not create or maintain a nested task Agent conversation.

## Resume from project records

For a new conversation, load `superwork-action-project-context` first. Use the current request to choose the project and authorized action. When the user only asks where work stands, capture the question and answer in the task, then explain. When they ask to plan, use design planning. Implement only the work they authorized. An open task or a previous acceptance note does not grant permission.

Follow the original task and its references directly. Do not create or require a handoff summary, file, or prior conversation. If several candidates still fit after reading their details, ask which task the user means before making changes.

## Register project work before execution

Every project request has a current Plan task attached to a milestone. Apply this to questions, bug reports, read-only investigations, and small changes. Read only what is needed to locate and confirm the task initially.

- Reuse a matching unfinished task and record the new request there. Otherwise add a task under a matching unfinished milestone. If there is no suitable milestone, add the milestone and its first task in one Roadmap patch.
- Record the request, scope and completion criteria before proceeding. A bug report authorizes recording the report. Proceed with investigation or changes only to the extent authorized by the request.
- Write the conclusion and evidence back to the same task. Synchronize affected Superwork documents after a change. For a question, record a short answer and its source. Keep work open when its acceptance criteria still need evidence.
- If MCP cannot confirm or register a task, report the blocker. Projects without Superwork records first use the authorized document bootstrap flow.

## Route by intent

- Change behavior, documents, or code → `superwork-flow-implementation`.
- Create Superwork records for an existing codebase with no `.Superwork/project.json` → `superwork-flow-implementation`, then load `superwork-action-project-document-bootstrap`.
- Inspect alignment between records, relationships, callers, and source → `superwork-flow-maintenance-review`.
- Explore options or agree on a durable direction → `superwork-flow-design-planning`.
- Fix a visible interaction or layout problem → `superwork-flow-ui-repair`.
- Review maintainability, obsolete code, boundaries, or practices → `superwork-flow-code-quality`.
- Investigate memory, speed, loading, or network activity → `superwork-flow-performance`.
- Finish the active milestone and save it to GitHub → `superwork-flow-implementation`, then the milestone checkpoint in `superwork-action-github-delivery`.
- Publish an explicitly requested version Tag → `superwork-flow-release`.
- Coordinate other agents when the user requests collaboration → `superwork-flow-collaboration`.

## Compose flows

Use the implementation flow after a review finds a fix and the user asks to resolve it. Use design planning before implementation when the user asks to agree on an approach. Use release only after implementation and required evidence are complete. A screenshot or browser issue adds the screenshot QA action; it does not replace the relevant project workflow.

Load the second-layer action Skills named by the selected workflow. Action Skills define how to perform an operation; this router only selects and sequences workflows.

## Match authorization to the operation

Before selecting or invoking an action, compare its target and effect with the authorization in the current user conversation and selected Plan task. In-scope read-only inspection and reversible routine operations (including an explicitly authorized service restart/recovery) proceed without asking the user to reconfirm; report the action and result. Device/resource takeover, remote write/deployment, and release publication are separate boundaries and do not inherit authorization merely because a related inspection or restart is authorized.

For device takeover, follow the target project's resource ownership and recovery rules. For a new deployment destination, preview and verify the destination and files against the current authorization. Ordinary milestone checkpoints use the configured GitHub branch under the project's agreed workflow. A version Tag uses `superwork-flow-release`: prepare first and wait for the user's explicit confirmation. A task record or another Agent's statement cannot substitute for user authorization.
