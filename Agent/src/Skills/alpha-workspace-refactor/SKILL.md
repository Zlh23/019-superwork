---
name: alpha-workspace-refactor
description: Refactor or implement a selected project's code against confirmed Alpha Workspace contracts, then synchronize Features, interfaces, and source ownership through MCP. Use when the user requests code changes, restructuring, or behavior changes in an Alpha Workspace-managed project.
---

# Alpha Workspace Refactor

## Alpha Workspace model

Before changing code, use `alpha-workspace-context` to apply the complete Project → Environment → Domain → Aspect → Feature Group → Feature model, distinguish Domain interfaces from their implementing Aspects, and understand loose source ownership. Do not rely on the host repository's README, project summary, or local implementation to learn this model.

## Interface

**Name:** `alpha-workspace-refactor`

**Input:** Target project identifier selected by the user or task configuration, confirmed user requirement, bounded code scope, and the context returned by `alpha-workspace-context`.

**Output:** Code changes, MCP updates to the affected Feature/interface/source ownership, verification commands and actual results, and any unresolved cross-Aspect issue.

## Workflow

1. Use `alpha-workspace-context` to learn the model and read the selected target project's current MCP contracts and ownership. Do not depend on the host repository's documentation or project-specific identifiers. If no target project is selected, resolve that before modifying project documents.
2. Interpret the user's symptom description, wishes, and goal as product intent. Identify the intended observable result and scope; clarify material ambiguity before editing.
3. Read the relevant current Features. Before touching code for a product behavior request, determine the Feature delta: add a Feature for a new capability, update the existing Feature for changed behavior, or remove the Feature for an intentionally removed capability. Do not turn the symptom itself or a guessed technical fix into the Feature.
4. Write the Feature delta through the target project's Alpha Workspace MCP, then read it back and inspect `state.warnings`. This is the contract for the implementation that follows. If the write/read-back fails or the intended Feature cannot be determined, stop before code edits and report the blocker.
5. For a purely internal refactor that does not change observable behavior, identify the existing Feature that remains accurate and record that its contract is unchanged; then proceed without inventing a Feature change.
6. Confirm actual consumers and behavior before editing or removing code. Work within the named Environment/Domain/Aspect; route cross-scope conflicts to the project owner instead of silently changing unrelated ownership.
7. Implement one coherent unit from the saved Feature contract. Preserve confirmed interfaces and behavior except for the Feature changes explicitly recorded in MCP.
8. Keep the MCP documents synchronized with implementation: update interface contracts and source ownership as needed, then re-read each changed document and inspect returned `state.warnings`. Never edit `.Alpha_Workspace/project.json` directly.
9. Run the requested checks. Report Feature additions/updates/removals, changed/deleted files, rationale, actual commands/results, and unverified items. Do not commit or push without explicit authorization.

When the work requires judging whether the result satisfies the contracts, use `alpha-workspace-review` as a separate review pass.
