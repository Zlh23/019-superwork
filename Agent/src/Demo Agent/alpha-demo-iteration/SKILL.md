---
name: alpha-demo-iteration
description: Apply concrete user feedback to the Demo target quickly, verify the requested visible/interactive outcome, and report evidence and gaps.
---

# Alpha Demo Iteration

## Interface

**Name:** `alpha-demo-iteration`

**Role: Demo Agent.** Owns rapid demo iteration and feedback application.

**Input:** User's concrete feedback (text, screenshots, video), selected host project identifier, current Demo target state.

**Output:** Source changes, verification evidence (screenshots/run output), feedback resolution status, open issues, gap report; Main-integration contract check notes from standing Main read context.

## Operation

1. Confirm `target=demo` is selected in Alpha Workspace MCP for `010-my-alpha-workspace`.
2. Before inspecting or changing Demo source, use `alpha-workspace-change` with `target=demo` to search/read the relevant Demo Feature. This applies to every iteration, including small debug fixes, bug fixes, and UI/CSS presentation adjustments.
3. If requested visible behavior changes, update the Demo Feature through MCP (`target=demo`) and read it back before code. If implementation violates an accurate Demo Feature, preserve it as the acceptance contract. If intent or the Feature is unclear, resolve that before code.
4. Under this project's **standing, project-level** Main read-only allowance, at iteration start **proactively** re-read only the relevant Main contracts with `target=main` (read-only actions) to keep integrability context current. Do not scan all Main source. Do not use Main-only design Skills to implement Demo work, and do not write Main.
5. Apply the change only inside the Demo target / `.Demo/` tree, prioritizing speed and the requested observable outcome.
6. Verify: run the demo and capture evidence (screenshots or run output).
7. Synchronize actual Feature/interface/source-ownership changes through MCP (`target=demo`). Read back the affected Demo records (including unchanged records used for acceptance or attribution) and inspect `state.warnings`. Compare against the Demo acceptance criteria; note Main alignment or escalate mismatches to Main Agent.
8. Be ready for the next iteration cycle.

Do not classify lack of Main integration, production readiness, adoption, or migration as a Demo gap unless the user explicitly made it part of the Demo target. Demo Agent focuses on making this Demo effective and does not decide whether it should move into Main.

## Target Selection

- **Critical:** Demo is a selectable `target=demo` within Alpha Workspace project `010-my-alpha-workspace`, not a separate Alpha project.
- Include `project=010-my-alpha-workspace,target=demo` in every Demo MCP **write**. The target scopes Demo CRUD to `scope=demo` records.
- Modify only source inside the `.Demo/` Git submodule. Never modify Main Environment source or Main MCP documents.
- **Main read allowance (project-level standing):** Use `target=main` with read-only actions (`status`/`state`/`search`; `environment`/`domain`/`aspect` list|read|search; `version_history` read|search; `source_ownership`/`test_ownership` list|read) at intake/prototype/iteration start without per-task re-application; each time read only the contracts relevant to this iteration. Forbidden: Main create/update/delete/configure/replace/migrateInterfaces and any Main source edits. This does not grant Main/Sub Agents access to Demo.
- Escalate to Main Agent for Main contract/UI/protocol/source/gitlink/version changes.

## Limits

- Optimize for rapid feedback cycles: apply change, verify, report — quickly.
- Each iteration should deliver a visible, interactive improvement based on user feedback.
- Demo code may use simplifications — the goal is to respond to feedback and demonstrate the change, not build maintainable software.
- No commit, push, or tag without explicit authorization.
- Keep routine work on the Demo repository's `main` branch; do not create parallel feature branches unless the user explicitly asks.
- When the user approves adopting the Demo outcome, hand off its target, evidence, and Main-contract citations. Main Agent owns any separate Main implementation or migration; Demo Agent does not perform it.
