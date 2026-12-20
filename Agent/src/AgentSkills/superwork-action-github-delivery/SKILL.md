---
name: superwork-action-github-delivery
description: Saves a completed Superwork milestone to GitHub main by default, without creating a branch.
---

# GitHub Delivery Action

## Inputs

The project, milestone, and current Plan.

## Milestone checkpoint

1. Inspect the configured GitHub remote, current branch, working tree and current Plan. Use `main` as the default destination; do not create or continue a work branch unless the user or project instructions explicitly name another branch. Multiple milestones may be current at once. Every in-progress task must belong to a current milestone.
2. Finish the milestone's tasks and synchronize affected Superwork documents through MCP. Call `complete_project_milestone` to run all relevant Domain tests in one local run. The tool executes identical commands once and adds the conclusion and Run ID to the milestone's tasks.
3. Before calling the completion tool, ensure the checkout is on `main`, because the tool commits and pushes to the current branch. If the checkout is on another branch, inspect its uncommitted changes and commits relative to `main`; preserve all user changes and move only the intended project work onto `main`. Do not create a branch to stage or deliver the milestone. If branch history diverges or changes cannot be moved safely without overwriting unrelated work, stop before the milestone completion call and ask the user how to resolve the conflict.
4. After the tests pass, the tool collects all project changes eligible for Git and saves them in one ordinary commit with the milestone title. Verify that the destination is `main` and that the remote contains the commit. Report the commit and destination. Keep Git Tags for explicit version releases.
