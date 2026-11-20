---
name: superwork-action-project-context
description: Collects the current Superwork project, Plan, documents, source locations, Git state, and existing test status before a project action. Use at the start of project implementation, review, UI, performance, or release work.
---

# Project Context Action

## Inputs

The user request, repository path, and requested scope.

## Procedure

1. Confirm the repository and project key; inspect `git status`, recent commit, and existing diffs without discarding them.
2. Check whether `.Superwork/project.json` exists. When it exists, read the current Project map and diagnostics through the project's MCP, then read the current Roadmap/Plan and relevant entity records; use project search to navigate, not to claim completeness. When it is absent, report that no project records or Plan exist and inspect repository-level context without pretending to have read them. If the user wants this existing codebase documented, hand off to `superwork-action-project-document-bootstrap`.
3. Read the applicable reusable workflow/action Skills under `Agent/src/AgentSkills/` and the relevant ProjectValidation records. Skills are the documented source content of the Agent Environment, which represents external Agents rather than an internal runtime. For a source claim, locate the actual source and caller.
4. Read current test status and recent run summaries where available. Distinguish untested/stale evidence from a failure and from an old pass.

## Output

Return the project key, current Plan/task, relevant records and source paths, diagnostics, test freshness, existing worktree changes, and any missing context that materially blocks the requested action.
