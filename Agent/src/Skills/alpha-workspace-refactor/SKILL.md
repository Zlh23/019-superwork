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
2. Confirm actual consumers and behavior before editing or removing code. Work within the named Environment/Domain/Aspect; route cross-scope conflicts to the project owner instead of silently changing unrelated ownership.
3. Implement one coherent unit. Preserve the confirmed interface and user-visible behavior unless the request explicitly changes it.
4. After each behavior is established, use MCP to update its Feature details, interface contract, and source ownership. Never edit `.Alpha_Workspace/project.json` directly.
5. Re-read each changed document and inspect the returned `state.warnings`. A document warning does not by itself mean the MCP write failed; report it accurately.
6. Run the requested checks. Report changed/deleted files, rationale, actual commands/results, and unverified items. Do not commit or push without explicit authorization.

When the work requires judging whether the result satisfies the contracts, use `alpha-workspace-review` as a separate review pass.
