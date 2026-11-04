---
name: superwork-action-github-delivery
description: Prepares a requested GitHub delivery and, after the user reviews and explicitly confirms preparation, performs the requested repository or Tag operation. Use when the user requests GitHub delivery.
---

# GitHub Delivery Action

## Inputs

The explicit GitHub operation, repository identity, requested version/tag, and current Plan/test evidence.

## Procedure

1. Inspect the configured remote, repository, current branch/commit, working tree, requested destination, and current Plan. Confirm the preassigned Tag format from current project rules.
2. On the initial upload request, perform **preparation only**. Synchronize documentation with every changed source/configuration/Skill file through MCP; reread affected records and inspect diagnostics. Repeat the sync if later fixes change code.
3. Check the release gate and current test evidence. Stop before publishing if required evidence is failing, missing, or stale; report the exact blocker.
4. Report “上传准备已就绪” with the candidate Tag, commit, synchronized document records, and verification evidence. Do not push/publish the Tag in this phase. Wait for explicit user confirmation after the report.
5. When the user subsequently confirms publication, perform only the requested GitHub operation. For a repository rename, verify the new canonical URL and remote configuration.
6. Verify the uploaded commit/Tag/repository result and reconcile the Plan through MCP when required.

## Output

For preparation, return the candidate repository URL, commit and Tag, synchronized records, release evidence, blockers, and explicitly state that publication is awaiting user confirmation. After confirmation and publication, return the exact resulting URL, commit and Tag, release evidence, and any operation that did not complete.
