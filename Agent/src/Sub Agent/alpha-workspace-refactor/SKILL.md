---
name: alpha-workspace-refactor
description: Refactor or implement a selected project's code against confirmed Alpha Workspace contracts, then synchronize Features, interfaces, and source ownership through MCP. Use when the user requests code changes, restructuring, or behavior changes in an Alpha Workspace-managed project.
---

# Alpha Workspace Refactor

## Alpha Workspace model

Before changing code, use `alpha-workspace-change` (which retrieves context through `alpha-workspace-context`) to apply the complete Project → Environment → Domain → Aspect → Feature Group → Feature model, distinguish Domain interfaces from their implementing Aspects, and understand direct Feature/Interface source claims with SHA-256 and complete line coverage. Reuse its fresh MCP readback instead of repeating the same reads. Do not rely on the host repository's README, project summary, or local implementation to learn this model.

## Interface

**Name:** `alpha-workspace-refactor`

**Role: Sub Agent.** Accepts bounded implementation work from Main Agent and returns code change evidence and verification results. Does not negotiate scope directly with the user.

**Input:** Target project identifier selected by the user or task configuration, confirmed user requirement, bounded code scope, and the context returned by `alpha-workspace-context`.

**Output:** Code changes, MCP updates to the affected Feature/interface/source ownership, verification commands and actual results, and any unresolved cross-Aspect issue.

## Workflow

1. Before implementation, require a confirmed `alpha-workspace-change` handoff for all code requests, including small debug fixes, bug fixes, and UI/CSS presentation adjustments; use explicit `target=main` and do not access Demo. If the caller has not provided it, invoke the Skill. Reuse its fresh context and Feature readback.
2. Follow the shared change gate: read the relevant Feature before inspecting implementation; update and read it back through MCP before code if requested behavior/presentation changes; for a bug that violates an accurate Feature, keep that Feature unchanged as the acceptance contract; if the Feature is missing, inaccurate, or intent is unclear, stop for contract resolution. For a purely internal refactor, record that the existing Feature remains accurate.
   - Do not implement Features with `isFuture=true` as part of current work. If the user explicitly activates one, update it to `isFuture=false` through MCP and read it back before implementation. Missing or `false` means current.
3. If an MCP prerequisite read or write fails, stop before code edits. Never bypass MCP by editing backing project JSON directly.
4. Interpret the confirmed outcome and bounded scope; clarify material ambiguity through Main Agent before editing. Do not turn a symptom or guessed technical fix into a Feature.
5. Confirm actual consumers and behavior before editing or removing code. Work within the named Environment/Domain/Aspect; route cross-scope conflicts to the project owner instead of silently changing unrelated ownership.
6. Before changing an exported callable or type, inspect its imports across Domain boundaries. If another Domain consumes it, update the provider Domain Interface and exact implementing Aspect through MCP in the same unit; synchronize affected callers and complete source claims. Do not promote same-Domain helpers to public interfaces.
7. When a relevant test suite exists, run it before code edits and record the baseline. Implement one coherent unit from the saved Feature contract. Preserve confirmed interfaces and behavior except for the Feature changes explicitly recorded in MCP.
8. Keep MCP documents synchronized with implementation: update actual Feature deltas, interface contracts, and source ownership as needed, then read back the affected Feature, interface, and ownership records (including unchanged records used for acceptance or attribution) and inspect `state.warnings`. If no contract change was needed, confirm the original Feature remains accurate. Follow the target project's documented test-file locations; do not register tests as production source unless its contract requires it. Resolve warnings within scope before handoff. Never edit `.Alpha_Workspace/project.json` directly.
9. Run the requested checks after implementation. Report Feature additions/updates/removals, changed/deleted files, rationale, baseline and final command results, and unverified items. Do not commit or push without explicit authorization.

When the work requires judging whether the result satisfies the contracts, use `alpha-workspace-review` as a separate review pass.

## Demo Boundary

Sub Agent works only on bounded main product project scopes. Sub Agent does not inspect or modify demo project docs, code, or Environment. Demo tasks route to Demo Agent.

## Alpha compatibility

Alpha versions do not promise tag or project-data compatibility. Treat unreadable old Alpha tags as unsupported; do not create migration adapters unless Main explicitly requests them.
