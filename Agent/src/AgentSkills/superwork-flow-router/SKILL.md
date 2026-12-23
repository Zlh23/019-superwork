---
name: superwork-flow-router
description: Resumes an existing Superwork project in a new conversation and selects and composes project-maintenance workflows for an external Agent using a project's task records as shared context.
---

# Project Task Workflow Routing

Use Superwork MCP to read the records needed for the request. When work already has a Plan task, use its scope, acceptance criteria, references, and evidence as shared context. Select the workflow that matches the requested outcome.

## Project workflow descriptions

At the start of each Superwork project engagement, read the project entity and inspect its `workflows` collection. These project-owned workflow descriptions explain how people and Agents use that project; they complement Plan task state and the Agent Skills that define reusable procedures.

When the collection is missing, empty, incomplete for an observed primary project flow, or stale after a behavior/Skill change, proactively create or complete the affected source-grounded descriptions through `superwork-action-document-patch`. Do not wait for a separate request to fill a clear gap. Preserve stable IDs and unaffected entries, and do not invent flows or project behavior that source, project records, or Skills cannot support. Record each guide as a complete procedure with its trigger, ordered steps, actual tools/commands, failure or routing branches, and completion result.

## Resume from project records

For a new conversation, load `superwork-action-project-context` first. With a known task ID, start with `read_task_context`. For a status question, explanation, discussion, investigation, or report of a defect, read the relevant records and answer in conversation. Read-only requests need no Plan task.

Follow the original task and its references directly. Do not create or require a handoff summary, file, or prior conversation. If several candidates still fit after reading their details, ask which task the user means before making changes.

## Confirm a task before changing code

Before changing project code, confirm a current Plan task attached to a milestone. Documentation-only changes, including project records, can be made directly.

- Reuse a matching unfinished task and record the new request there. Otherwise add a task under a matching unfinished milestone. If there is no suitable milestone, add the milestone and its first task in one Roadmap patch.
- Record the change's scope and completion criteria, reusing the existing task details when they already cover the request.
- Write the conclusion and evidence back to the same task. Synchronize affected Superwork documents. Keep the task open when acceptance still needs evidence.
- If a code task cannot be confirmed or registered, report the blocker for the code change. Projects without Superwork records can use the document bootstrap flow.

## Route by intent

- Change behavior, UI, documents, or code → `superwork-flow-implementation`.
- Create Superwork records for an existing codebase with no `.Superwork/project.json` → `superwork-flow-implementation`, then load `superwork-action-project-document-bootstrap`.
- Inspect alignment between records, relationships, callers, and source → `superwork-flow-maintenance-review`.
- Explore options or agree on a durable direction → `superwork-flow-design-planning`.
- Review maintainability, obsolete code, boundaries, or practices → `superwork-flow-code-quality`.
- Investigate memory, speed, loading, or network activity → `superwork-flow-performance`.
- Finish the active milestone and save it to GitHub → `superwork-flow-implementation`, then the milestone checkpoint in `superwork-action-github-delivery`.
- Publish the current version when the user asks to release it → MCP `publish_project_release`.
- Coordinate other agents when the user requests collaboration → `superwork-flow-collaboration`.
- Refresh the MCP connection or installed Skills after changing their 019 sources/configuration → `superwork-action-refresh-mcp-skills`.

## Compose flows

Use the implementation flow when the user asks to fix a finding. Use design planning when the user asks to agree on an approach. Use release after implementation and required evidence are complete. Treat a supplied UI screenshot as context for the requested change. The user checks the resulting interface in actual use.

Load the second-layer action Skills named by the selected workflow. Action Skills define how to perform an operation; this router only selects and sequences workflows.

## Match authorization to the operation

Before selecting or invoking an action, compare its target and effect with the authorization in the current user conversation and selected Plan task. In-scope read-only inspection and reversible routine operations (including an explicitly authorized service restart/recovery) proceed without asking the user to reconfirm; report the action and result. Device/resource takeover, remote write/deployment, and release publication are separate boundaries and do not inherit authorization merely because a related inspection or restart is authorized.

For device takeover, follow the target project's resource ownership and recovery rules. For a new deployment destination, preview and verify the destination and files against the current authorization. Ordinary milestone checkpoints go to GitHub `main` by default and do not create a branch. Follow another branch only when the user or project instructions explicitly specify it; see `superwork-action-github-delivery` to move safely from a non-main checkout. An explicit user request to publish the current version authorizes `publish_project_release`.
