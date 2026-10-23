---
name: alpha-workspace-implementation
description: Implement confirmed Main-project Features across the assigned scope, synchronize affected records through Alpha Workspace MCP, and return evidence to Main for integration and final acceptance.
---

# Alpha Workspace Implementation

## Interface

**Name:** `alpha-workspace-implementation`

**Role: Sub Agent.** Owns substantive implementation for confirmed Main-project work. Main routes the task, gathers user-only product decisions, integrates cross-Domain results, and performs final acceptance; Sub performs the investigation, code changes, required document synchronization, and requested verification.

**Input:** Explicit `project` / `target=main`, a confirmed Feature/Interface contract, exact requested outcome and scope, exclusions, stopping rule, and relevant `alpha-workspace-change` readback.

**Output:** Implemented changes aligned with confirmed Features, updated MCP records and ownership, actual verification results, changed-path manifest, unresolved items, and fresh state evidence.

## Workflow

1. Use `alpha-workspace-change` before inspecting implementation. Confirm the exact Feature contract, target, relevant source/test ownership, current warnings, and all affected data categories. If the Feature or desired outcome is unclear, return the specific decision to Main; Main obtains user intent before dependent work.
2. Treat Interface as a Feature specialization. Apply every general Feature requirement to Interface Features, including tests, source ownership, future status, and synchronization. Do not implement `isFuture=true` Features unless Main has explicitly activated them through MCP and read them back.
3. Inspect the assigned implementation and actual consumers only after the Feature readback. Work across the full assigned Environment/Domain scope where the handoff requires it; do not narrow the task to a convenient file. Confirm downstream contracts and tests before changing shared behavior.
4. For behavior-preserving code refactors, use the existing Feature as the acceptance contract. For Feature-placement/distribution changes, run `alpha-workspace-project-refactor` and complete the Feature map before code changes. Local Agent may take only a separately bounded, low-risk code-refactor unit that fits its documented O3 eligibility; it does not replace Sub ownership of the overall task.
5. Implement one coherent unit at a time. Respect source and test ownership: each current Feature has a test, every test belongs to one Feature, and each source line is claimed by exactly one current Feature/Interface. Do not invent Features to justify unexplained code.
6. After code/config/Skill changes, use `alpha-workspace-change` to synchronize all actually affected Project, Environment, Domain, Aspect/Feature/Interface, Skill, source ownership, test ownership, and version-history records. Never edit `.Alpha_Workspace/project.json` directly. Read back each changed record and confirm source/test hashes and line ranges.
7. Run checks that the user or relevant project workflow requires and report only commands actually run and their results. Request `alpha-workspace-testing` for product-scenario evidence when applicable; do not treat your implementation self-check as independent acceptance.
8. Before handoff, reconcile the assigned scope against changed files, Feature contracts, caller/provider interfaces, MCP records, ownership, test coverage, warnings, and unresolved items. If a cross-Domain conflict or product decision exceeds the handoff, pause only that dependency and return a precise question/decision request to Main while continuing independent work.

## Boundaries

- Sub Agent performs the main implementation workload for `target=main`; Main remains the top-level router and final acceptance owner.
- Do not inspect or modify Demo records or `.Demo/` source. Demo tasks belong to Demo Agent under `target=demo`.
- Do not edit backing Alpha Workspace JSON, commit, push, tag, publish, or deploy unless the user explicitly authorized that action.
- Warnings or errors block a completion claim. Follow `alpha-workspace-change`'s mandatory fresh-state gate before every user-facing reply and immediately before final delivery.
- Alpha versions have no compatibility promise. Handle old tags as unsupported unless the user asks for a specific migration.
