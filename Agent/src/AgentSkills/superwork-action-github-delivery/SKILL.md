---
name: superwork-action-github-delivery
description: Saves a completed Superwork milestone to its GitHub branch or publishes a separately requested version Tag after explicit confirmation.
---

# GitHub Delivery Action

## Inputs

The explicit GitHub operation, repository identity, requested version/tag, and current Plan/test evidence.

## Milestone checkpoint

1. Inspect the configured GitHub remote, branch, working tree and current Plan. Multiple milestones may be current at once. Every in-progress task must belong to a current milestone.
2. Finish the milestone's tasks and synchronize affected Superwork documents through MCP. Call `complete_project_milestone` to run all relevant Domain tests in one local run. The tool executes identical commands once and adds the conclusion and Run ID to the milestone's tasks.
3. After the tests pass, the tool collects all project changes eligible for Git and saves them in one ordinary commit with the milestone title. It pushes the commit to the current branch and verifies the remote result. Report the commit and destination. Keep Git Tags for explicit version releases.

## Version Tag

1. Inspect the configured remote, candidate commit, requested Tag and current Plan.
2. On an initial request to release a version, prepare the Tag and verify the locally accepted candidate commit. Report “上传准备已就绪” with the candidate Tag, commit, and evidence. Wait for the user's explicit confirmation.
3. After confirmation, create and push the requested Tag on that commit and verify the remote result. Update the active Plan through MCP. Advance the default Alpha minor candidate, remove completed tasks, and retain unfinished work. A custom Tag leaves the default Alpha sequence based on the latest published Alpha Tag. An explicit major advance clears the previous active milestones and tasks. Published snapshots preserve history.

## Output

For preparation, return the candidate repository URL, commit and Tag, synchronized records, release evidence, blockers, and explicitly state that publication is awaiting user confirmation. After confirmation and publication, return the exact resulting URL, commit and Tag, release evidence, and any operation that did not complete.
