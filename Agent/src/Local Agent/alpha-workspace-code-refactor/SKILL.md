---
name: alpha-workspace-code-refactor
description: Improve internal code structure while keeping all current Feature contracts, placement, public behavior, and interfaces unchanged. Use only for behavior-preserving code refactors in a Main project.
---

# Alpha Workspace Code Refactor

## Interface

**Name:** `alpha-workspace-code-refactor`

**Role: Local Agent (O3).** Accepts a bounded Main behavior-preserving refactor with fixed scope and existing contracts. Does not negotiate product scope or reorganize project Features. Eligibility is evidence-limited: prior isolated O3 tests showed narrow success for this bounded case; this does **not** claim Local is error-free.

**Input:** Confirmed behavior-preserving refactor goal, explicit project and `target=main`, bounded Environment/Domain/files, clear stop/escalation rule, and the fresh Feature/readback handoff from `alpha-workspace-change`.

**Output:** Internal code changes, baseline and final verification evidence, updated source/test ownership records, warning state, and unresolved issues.

## Local eligibility and stop/escalation

Local may execute this Skill **only** when Feature content, semantics, location, grouping, distribution, future status, observable behavior, and public contracts stay fixed, and the file/Domain scope is bounded and stated. **Stop and escalate to Main/Cursor** if behavior or an interface must change (`alpha-workspace-implementation` after Feature update), if Feature placement/distribution must change (`alpha-workspace-project-refactor`), if scope is unbounded, or if Demo access is required.

## Workflow

1. Before inspecting implementation, use `alpha-workspace-change` to read the relevant Feature, Interface, source ownership, and test ownership through Alpha Workspace MCP. Reuse this context and preserve those Features as the acceptance contract.
2. Refactor only internal structure: boundaries, duplication, readability, or dependency direction. Feature content, semantics, location, grouping, distribution, future status, observable behavior, and public contracts must remain unchanged. Do not update Feature records as part of this Skill.
3. If behavior or an interface must change, stop and route to Sub Agent `alpha-workspace-implementation` after Main Agent obtains any needed user decision and the Feature is updated through MCP. If Feature placement or distribution must change, stop and route to Sub Agent `alpha-workspace-project-refactor`.
4. Record relevant test baselines, make one bounded change, and run the relevant checks. Do not turn cleanup into an unrequested feature.
5. Hand the result to `alpha-workspace-change` to update actual source hashes/ranges and test file hashes/test-case ownership/ranges. Read back all changed records and acceptance-held Features.
6. Before each handoff or completion response, read the latest MCP `state(project,target)`. Warnings or a failed read block a completion claim. Final acceptance remains Main/Cursor.
7. Work only in Main. Follow `alpha-workspace-flow` for large non-overlapping assignments. Do not recurse-delegate, touch Demo, or edit `.Alpha_Workspace/project.json` directly.

**Return:** Changed paths, evidence that behavior and contracts stayed fixed, checks run, synchronized MCP ownership, warnings, and unverified items.
