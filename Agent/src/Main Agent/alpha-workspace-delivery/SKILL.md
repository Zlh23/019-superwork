---
name: alpha-workspace-delivery
description: Prepare a traceable project handoff after implementation, testing, and review by checking synchronized Alpha Workspace records and reporting exact changes and verification evidence.
---

# Alpha Workspace Delivery

## Interface

**Name:** `alpha-workspace-delivery`

**Role: Main Agent.** Retains final acceptance responsibility even when Testing/Review is delegated to Sub Agent. Consolidates delivery evidence from Sub Agent results.

**Input:** User goal, selected project, changed paths or diff, Feature delta, test and review results, and any explicit commit or publication authorization.

**Output:** A delivery record covering changed and deleted files, Feature changes, MCP synchronization and warnings, checks and actual results, unresolved items, line-count changes when useful, and commit/push status.

## Workflow

1. Use `alpha-workspace-validation` and `alpha-workspace-review` as appropriate to verify project records and implementation evidence. Read only the relevant scope through MCP and inspect the actual diff.
2. Confirm the implementation follows the read-back Feature contract; affected interface documentation, source ownership, and test ownership are synchronized through MCP; and required tests/checks have actual results. Read back updated records, hashes, and `state.warnings`.
3. For an explicitly requested release, identify the already-published baseline, current branch/HEAD, remote ref, working-tree changes, and existing version tags before choosing the next version. Never relabel an already-published commit, reuse a tag, or force-move an existing tag.
4. Advance the selected Alpha/Beta product version consistently: update `versionHistory` and the project display label through Alpha Workspace MCP and read them back; update the API/OpenAPI contract and runtime version constants; update UI/Backend package versions and lockfile roots; update current-version assertions and contract tests. Keep deliberately historical tag names/fixtures unchanged. Do not edit `.Alpha_Workspace/project.json` directly. Alpha versions require no compatibility layer.
5. Run the relevant complete test suites and type checks, inspect `git diff --check`, and confirm Main MCP warnings are clear. If any check fails, fix or report the exact blocker before publishing; do not hide a failed check behind a successful build or another suite.
6. Keep Demo delivery under Demo Agent ownership. Main may publish only a committed Demo gitlink supplied by its owner; do not inspect or stage Demo source as part of a Main release.
7. Commit, push, tag, publish, or deploy only when the user explicitly authorized that specific action for the current changes. Before push, verify no conflicting remote update appeared and the target tag is still absent. Report the release tag, commit, remote ref, tests/checks, warnings, and any intentionally excluded work.
8. Summarize additions, modifications, and deletions with reasons. If reporting line counts, include tracked changes and untracked added files; distinguish code from data/docs. Do not claim efficiency or token savings without measured comparable evidence.
9. When the user explicitly advances the product version, record its capability and contract changes plus how Agents must handle older records in structured `versionHistory`; maintain it manually through MCP. Do not keep a separate Markdown version-history file, generate entries automatically, or bulk-rewrite old Features and tags; absent `isFuture` means current.
10. List unresolved cross-Aspect issues, warnings, and unverified behavior. Record the current branch, HEAD SHA, relevant remote ref/SHA, and whether the working tree contains uncommitted changes. Distinguish a published baseline from later local changes; earlier authorization to upload a baseline does not authorize publishing subsequent changes.

## Boundaries

- Delivery does not replace testing or independent review.
- Do not infer authorization to publish from authorization to implement or report.
- Main Agent delivers only `target=main`. Route Demo delivery to Demo Agent, who verifies `target=demo` without Main Agent reading or inspecting Demo documents or `.Demo/` source.
