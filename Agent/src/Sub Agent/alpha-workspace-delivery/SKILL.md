---
name: alpha-workspace-delivery
description: Prepare a traceable delivery or explicitly authorized release handoff using verified implementation, review, test, and Alpha Workspace MCP evidence.
---

# Alpha Workspace Delivery

## Interface

**Name:** `alpha-workspace-delivery`

**Role: Sub Agent.** Owns substantive delivery preparation and evidence gathering for `target=main`. Main routes the task and retains final acceptance and release decisions; this Skill does not infer permission to publish.

**Input:** Explicit project/target, confirmed Feature scope, changed paths or diff, implementation/test/review evidence, current MCP state, and any release authorization supplied by the user.

**Output:** A coverage-backed delivery handoff with synchronized documentation and ownership, actual checks and results, warnings, unresolved items, release plan if requested, and exact publication boundary.

## Workflow

1. Use the requested Feature/Interface as the acceptance basis. Read the relevant Project, Environment, Domain, Features, source/test ownership, current warnings, and actual changes through Alpha Workspace MCP plus the necessary source files. Never read `.Alpha_Workspace/project.json` directly.
2. Confirm that the implementation follows the read-back Feature contract; affected interface documentation, source ownership, and test ownership are synchronized through MCP; and requested checks have actual results. Run the relevant tests, type checks, and `git diff --check` when the delivery scope requires them. Record coverage and any unverified areas rather than implying completeness.
3. For a requested release, identify the published baseline, current branch/HEAD, remote ref, working-tree changes, and existing version tags before preparing a plan. Never relabel a published commit, reuse a tag, or force-move an existing tag.
4. Product versions use exactly `Alpha <major>.<minor>.<three-digit sequence>`; the matching Git tag is lowercase `alpha-<major>.<minor>.<three-digit sequence>`, optionally followed by a descriptive suffix. The user alone chooses or changes the Alpha prefix, major, and minor. The Agent may choose only an unused three-digit sequence within the already confirmed major/minor. For a new project, obtain the user's major/minor first and initialize sequence `000`.
5. When the user explicitly advances a version, synchronize the project display label and structured `versionHistory` through Alpha Workspace MCP, then read them back. Update the current product-version declarations, API/OpenAPI declarations, and relevant version assertions consistently. Keep package-manager SemVer as package metadata. Do not rewrite historical entries/tags, create compatibility layers for Alpha versions, or edit backing JSON.
6. Clear all in-scope warnings before presenting a clean handoff. Read fresh MCP state for each explicit project/target; if the UI/API is available, also compare its target diagnostics. Report every remaining warning and exact blocker. Do not claim delivery is complete while warnings remain or state cannot be read.
7. Keep Demo delivery under Demo Agent ownership. Do not inspect or stage Demo source/records; Main may include only a committed Demo gitlink supplied by its owner.
8. Prepare, but do not execute, commit, push, tag, publish, or deploy unless the user explicitly authorized that exact external action for these changes. Main retains the final release decision. Before an authorized push, check for a conflicting remote update and confirm the target tag is absent.
9. Return a concise coverage manifest: changed/deleted paths and reasons, Feature/MCP synchronization, actual checks and results, warnings, unresolved items, release plan, branch/HEAD/remote details when relevant, and explicitly unverified areas. Do not claim token or efficiency savings without comparable measured data.

## Boundaries

- This Skill prepares substantive evidence and a reviewable delivery plan; Main performs final integration acceptance and makes publication decisions.
- Do not repeat full review/testing when valid evidence covers the same Feature and code baseline. Route concrete gaps to the responsible Sub Agent phase Skill.
- Main owns only `target=main`; route Demo delivery to Demo Agent without inspecting its records or source.
- Follow `alpha-workspace-change`'s per-reply fresh-state gate. Non-empty warnings or failed MCP reads block a clean completion claim.
