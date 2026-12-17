---
name: superwork-action-github-delivery
description: Saves a completed Superwork milestone to its GitHub branch.
---

# GitHub Delivery Action

## Inputs

The project, milestone, and current Plan.

## Milestone checkpoint

1. Inspect the configured GitHub remote, branch, working tree and current Plan. Multiple milestones may be current at once. Every in-progress task must belong to a current milestone.
2. Finish the milestone's tasks and synchronize affected Superwork documents through MCP. Call `complete_project_milestone` to run all relevant Domain tests in one local run. The tool executes identical commands once and adds the conclusion and Run ID to the milestone's tasks.
3. After the tests pass, the tool collects all project changes eligible for Git and saves them in one ordinary commit with the milestone title. It pushes the commit to the current branch and verifies the remote result. Report the commit and destination. Keep Git Tags for explicit version releases.
