---
name: alpha-workspace-intake
description: Turn a user's request, problem report, or project idea into confirmed outcomes, scenarios, constraints, and candidate Feature changes before design or implementation begins.
---

# Alpha Workspace Intake

## Interface

**Name:** `alpha-workspace-intake`

**Input:** User's request and constraints, selected project identifier, and any known acceptance evidence.

**Output:** A concise, confirmed intent brief with observable outcomes, important scenarios, boundaries, affected project concepts, and candidate Feature additions, changes, or removals. Mark unresolved decisions explicitly.

## Workflow

1. Identify the target project from the user's instruction or task configuration. Do not infer it from the Skill host. If no project is selected, ask which project is in scope before project-specific MCP reads.
2. Use `alpha-workspace-context` and the target project's MCP to retrieve only the relevant Environment, Domain, Aspect, Feature, interface, and warnings. Continue independent read-only discovery while a material question is pending.
3. Translate symptoms and wishes into an observable result. State the triggering situation, expected behavior, important boundary cases, and any explicit non-goals. Do not turn a guessed technical fix into a Feature.
4. Compare the intent with existing Features and identify the candidate delta: add, update, remove, or no behavior change. Keep product capabilities separate from work history and implementation notes.
5. Ask only for information that materially changes scope or acceptance. Bundle related questions; otherwise proceed with a clearly stated, reversible assumption.
6. If the user requested planning only, deliver the intent brief and stop before document or code changes. If the user requested execution, pass the confirmed brief to `alpha-workspace-design` or `alpha-workspace-refactor`; the next Skill must write and read back the Feature delta through MCP before dependent code edits.

## Boundaries

- This Skill does not edit code or write project documents.
- Do not require the user to repeat information already established in the conversation or MCP records.
- Preserve the user's latest correction when earlier statements conflict.
- Main Agent operates on `target=main`. Route Demo requests to Demo Agent, who uses `target=demo` and does not access Main documents or source.
- A user-approved request to adopt a Demo outcome into Main is a separate Main project change. Work from the approved behavior and evidence handoff; Demo Agent does not perform the migration.
