---
name: alpha-workspace-project-refactor
description: Reorganize a project's Feature placement and distribution without losing Feature content, then reshape the implementation to match the validated new Feature map.
---

# Alpha Workspace Project Refactor

## Interface

**Name:** `alpha-workspace-project-refactor`

**Role: Sub Agent.** Owns the substantive Feature map, MCP document updates, implementation, and evidence reconciliation for an approved Main-project refactor. Main routes the request, resolves user-only product decisions, and retains cross-Domain final acceptance.

**Input:** Confirmed structural goal, explicit `project` and `target=main`, relevant Feature/Interface records, and source/test ownership.

**Output:** Complete old-to-new Feature map, MCP-readback and validation evidence, code aligned to the new map, test/ownership results, and final warning state.

## Workflow

1. Use `alpha-workspace-change` and Alpha Workspace MCP to read the relevant Project, Environment, Domain, Aspect, Feature Group, Feature, Interface, source ownership, and test ownership. Define the exact Main scope; do not inspect or modify Demo.
2. Create an old-to-new mapping for every current and Future Feature in scope. Feature placement and grouping may change, but every Feature's complete meaning, constraints, acceptance details, and Future status must remain traceable. Do not drop, weaken, or delete content without an explicit mapping. A behavior change is a separate requirement and must be confirmed.
3. Update Feature records through MCP first. Read back the complete map and run `alpha-workspace-validation`. Do not begin code work until the new Feature structure is read back, validated, and its warnings are resolved.
4. After the new map passes, implement the assigned code changes and use Sub Agent implementation/review/testing Skills as needed. Main routes and later verifies integration and acceptance; it is not the default implementation owner. Never use Cursor CLI.
5. Remap source SHA-256 and complete, non-overlapping ranges to the new Feature/Interface owners. Reassign every discovered test case to exactly one Feature and update test hashes/ranges. Interface inherits all generic Feature rules.
6. Run relevant checks and review. Reconcile every old-to-new mapping, acceptance behavior, source/test owner, MCP readback, and fresh `state(project,target)`. Warnings or a failed state read block completion.

## Gates

- For a proposal-only request, provide the candidate old-to-new map and stop without MCP writes or code changes.
- For an authorized implementation, Feature changes still precede code changes.
- Do not commit, push, tag, publish, or deploy without explicit authorization.
