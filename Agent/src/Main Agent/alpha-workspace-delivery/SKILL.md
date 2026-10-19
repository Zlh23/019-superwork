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
2. Confirm the implementation follows the read-back Feature contract; affected interface documentation and source ownership are synchronized through MCP; and the required tests and checks have actual recorded results.
3. When the user explicitly advances the product version, update the project's structured `versionHistory` value through Alpha Workspace MCP, then read it back. Record each version's capability and contract changes plus how Agents must handle older records. Do not keep a separate Markdown history file, generate entries automatically, or bulk-rewrite old Features and tags; absent `isFuture` means current.
4. Summarize additions, modifications, and deletions with reasons. If reporting line counts, include tracked changes and untracked added files (for example, combine diff statistics with line counts for new files); distinguish code from data/docs. Do not claim efficiency or token savings without measured comparable evidence.
5. List unresolved cross-Aspect issues, warnings, and unverified behavior. Do not hide a failed check behind a successful build or test.
6. Record the current branch, HEAD SHA, relevant remote ref/SHA, and whether the working tree contains uncommitted changes. Distinguish an already-published baseline from later local changes; earlier authorization to upload a baseline does not authorize publishing subsequent changes.
7. Commit, push, tag, publish, or deploy only when the user explicitly authorized that specific action for the current changes. Otherwise leave the result ready for handoff and say that no external delivery action occurred.

## Boundaries

- Delivery does not replace testing or independent review.
- Do not infer authorization to publish from authorization to implement or report.
- Main Agent delivers only `target=main`. Route Demo delivery to Demo Agent, who verifies `target=demo` without Main Agent reading or inspecting Demo documents or `.Demo/` source.
