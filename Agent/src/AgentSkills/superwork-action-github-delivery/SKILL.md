---
name: superwork-action-github-delivery
description: Prepares a requested GitHub delivery and, after the user reviews and explicitly confirms preparation, performs the requested repository or Tag operation. Use when the user requests GitHub delivery.
---

# GitHub Delivery Action

## Inputs

The explicit GitHub operation, repository identity, requested version/tag, and current Plan/test evidence.

## Procedure

1. Inspect the configured remote, repository, current branch/commit, working tree, requested destination, and current Plan. The active Plan version is the next candidate; it is not the latest published Tag.
2. Finish one Plan task at a time. Before committing a completed task, synchronize every changed source/configuration/Skill record through MCP and inspect diagnostics. Commit and push that task as one ordinary Git commit. Do not create a Tag for a task commit or mix incomplete unrelated tasks into it.
3. On an initial request to upload/release a version, perform **preparation only**. Confirm all Plan tasks intended for this version, synchronize documents, and check the release gate against the exact candidate commit. Stop if required evidence is failing, missing, or stale; report the exact blocker.
4. Report “上传准备已就绪” with the candidate Tag, commit, synchronized records, and evidence. Do not push the Tag in this phase. Wait for the user to review and explicitly confirm.
5. Only after a subsequent explicit confirmation, create and push the requested Tag pointing to the prepared commit. A task commit, upload preparation, or inferred authorization is not permission to publish a Tag.
6. Verify the pushed Tag and commit. Then update the active Plan through MCP: after an Alpha minor release, advance to the next `alpha-M.(m+1)` candidate, remove completed tasks from the active Plan, and retain unfinished tasks and milestones. A user-specified custom Tag takes precedence for that release; the default Alpha sequence still follows the latest published Alpha Tag. When the user explicitly advances the major number, clear previous active milestones and tasks; published Tag snapshots retain their historical state.

## Output

For preparation, return the candidate repository URL, commit and Tag, synchronized records, release evidence, blockers, and explicitly state that publication is awaiting user confirmation. After confirmation and publication, return the exact resulting URL, commit and Tag, release evidence, and any operation that did not complete.
