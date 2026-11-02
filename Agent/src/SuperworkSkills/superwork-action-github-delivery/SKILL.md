---
name: superwork-action-github-delivery
description: Checks a requested GitHub upload, repository rename, commit, or version tag against the local Plan and verified release evidence. Use when the user requests GitHub delivery.
---

# GitHub Delivery Action

## Inputs

The explicit GitHub operation, repository identity, requested version/tag, and current Plan/test evidence.

## Procedure

1. Inspect the configured remote, repository, current branch/commit, working tree, and requested destination. Confirm the requested operation and tag format from the current project rules.
2. Check the release gate and current test evidence. Stop before publishing if required evidence is failing, missing, or stale; report the exact blocker.
3. Perform only the GitHub operation the user requested. For a repository rename, verify the new canonical URL and remote configuration.
4. Verify the uploaded commit/tag/repository result and reconcile the Plan through MCP when required.

## Output

Return the exact repository URL, commit and tag, release evidence, and any operation that did not complete.
