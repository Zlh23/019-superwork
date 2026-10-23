---
name: alpha-workspace-create
description: Coordinate a new product from its idea to a first verified delivery by invoking the existing phase Skills without duplicating their instructions.
---

# Alpha Workspace Create

## Interface

**Name:** `alpha-workspace-create`

**Role:** Sub Agent. Executes the end-to-end project creation workflow after Main routes the request and obtains required user decisions.

**Input:** Product idea, constraints, acceptance needs, selected and registered Alpha Workspace project, and requested stopping point.

**Output:** A documented and, when requested, implemented starting product with Feature contracts, validation and test evidence, review findings, and a delivery handoff. Stop at the user's requested stage.

## Workflow

1. Confirm the selected host project and explicit target. Use `alpha-workspace-context` for the model and current state; do not infer a project from the Skill host or rely on MCP defaults. Main creation uses `target=main`; route Demo creation to Demo Agent.
2. Before recording the first project version, ask the user to choose the product `Alpha <major>.<minor>` line if it has not already been confirmed. The Agent may initialize only the final sequence as `.000`; it must not invent or infer the prefix, major, or minor. For an already-versioned project, preserve its confirmed line and read the current label/history through MCP.
3. Call `alpha-workspace-intake` to turn the idea into confirmed outcomes, scenarios, boundaries, and candidate Features. Continue with its returned brief; do not repeat its questions or restate its procedure.
4. Call `alpha-workspace-reference` only if an unresolved reference decision could change the design. Feed its evidence and the accepted decision to Design.
5. Call `alpha-workspace-design` to record the initial Feature delta, minimum structure, interfaces, and known source ownership through MCP. Call `alpha-workspace-validation` and resolve blocking contract gaps before implementation.
6. If implementation is requested, pass the accepted Feature contracts through `alpha-workspace-change`, then call `alpha-workspace-implementation` with the bounded scope. Validate the updated records and source ownership after implementation.
7. Call `alpha-workspace-testing` for requested behavior evidence, then `alpha-workspace-review` for an independent assessment. Route findings to the responsible phase Skill and repeat only the affected checks.
8. Call `alpha-workspace-delivery` when the requested work is ready to hand off. Report completed stages, evidence, unresolved items, and the stopping point.

## Invocation rules

- Skills are callable phases. Pass the selected project/target, confirmed brief, relevant MCP records, decisions, and evidence to the next Skill. The called Skill returns its artifact and status to this caller; it does not restart completed phases or ask the user to repeat known context.
- If the first delivery spans multiple independent Environments/Domains or implementation units, follow `alpha-workspace-flow`'s long-context rule. Keep requirements and Feature decisions with Main; delegate only bounded independent work when current user and global instructions permit, and pass forward concise decisions/evidence instead of full phase transcripts.
- Use `alpha-workspace-flow` when the user requests general routing or a partial task rather than starting a new product end to end.
- Skip Reference when it cannot change a decision; skip implementation, testing, review, or delivery when outside the user's requested scope. Never claim a skipped phase completed.
- Sub Agent uses `target=main`. Demo work belongs to Demo Agent and `target=demo`; do not read or modify Demo records or source here.
- Features marked `isFuture=true` are not part of current creation acceptance unless the user explicitly activates them and they are updated/read back through MCP.
- Alpha versions do not promise compatibility. Use `version_history` MCP for version-specific guidance; do not add automatic migrations or adapters by default.

## Boundary

This Skill starts from a selected, registered Alpha Workspace project, which may be an empty repository. Alpha Workspace MCP has no Project-registration or repository-creation operation; if the target is not registered, stop and report that prerequisite rather than claiming to create it. This Skill does not publish, commit, tag, or deploy without explicit authorization.
