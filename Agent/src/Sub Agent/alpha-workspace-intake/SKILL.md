---
name: alpha-workspace-intake
description: Turn a user's request, problem report, or project idea into confirmed outcomes, scenarios, constraints, and candidate Feature changes before design or implementation begins.
---

# Alpha Workspace Intake

## Interface

**Name:** `alpha-workspace-intake`

**Input:** User's request and constraints, selected project identifier and explicit `target` (`main` or `demo`), and any known acceptance evidence.

**Output:** A concise, confirmed intent brief with observable outcomes, important scenarios, boundaries, affected project concepts, and candidate Feature additions, changes, or removals. Mark unresolved decisions explicitly.

## Workflow

1. Identify the host project and explicit `target` from the user's instruction or task configuration. Do not infer them from the Skill host or rely on an MCP default. If either is missing, ask before project-specific MCP reads.
2. Use `alpha-workspace-context` and the target project's MCP to retrieve only the relevant Environment, Domain, Aspect, Feature, interface, and warnings. Pass `project` and `target` on every call. Continue independent read-only discovery while a material question is pending.
3. Translate symptoms and wishes into an observable result. State the triggering situation, expected behavior, important boundary cases, and any explicit non-goals. Do not turn a guessed technical fix into a Feature.
4. Compare the intent with existing Features and identify the candidate delta: add, update, remove, or no behavior change. Keep product capabilities separate from work history and implementation notes.
   - Treat `isFuture=true` only as a future placeholder. Do not count it as current behavior or a current defect; it becomes current only after explicit user activation and MCP update/readback to `isFuture=false`.
5. Ask only for information that materially changes scope or acceptance. Bundle related questions; otherwise proceed with a clearly stated, reversible assumption.
6. If the user requested planning only, deliver the intent brief and stop before document or code changes. For execution, return the brief to the calling Skill; use `alpha-workspace-design` for a scoped change or let `alpha-workspace-create` coordinate a new-product lifecycle. Do not restart prior work or ask for known context again.

## Boundaries

- This Skill does not edit code or write project documents.
- Preserve the user's latest correction when earlier statements conflict.
- Sub Agent handles routed Main work with `target=main`. Main routes Demo requests to Demo Agent, who uses `target=demo` and has standing project permission to read relevant Main baseline contracts at each stage start; Demo Agent cannot write Main records or source, and Sub Agent does not read or modify Demo content.
- Alpha versions do not promise data or tag compatibility. Do not design migration or compatibility work unless the user explicitly requests it; use `version_history` MCP for version-specific Agent rules.
- A user-approved request to adopt a Demo outcome into Main is a separate Main project change. Work from the approved behavior and evidence handoff; Demo Agent does not perform the migration.
