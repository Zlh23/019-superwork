---
name: superwork-action-agent-coordination
description: Defines a bounded task for another coding agent, waits for its result, and independently reviews and integrates the delivered work. Use only when the user authorizes agent collaboration.
---

# Agent Coordination Action

## Inputs

The authorized task, shared repository state, independent work units, and acceptance criteria.

## Procedure

1. Confirm the user has requested or authorized delegation. Do not launch another agent merely because parallel work is possible.
2. Preserve the coordination boundary: the initiating Agent selects one current Plan task and owns user clarification and project-level routing; any explicitly authorized collaborator works only inside that task and reports back. Do not create a project-owned persistent task thread, change the selected task identity, or recursively delegate through a nested project Agent.
3. Give an explicitly authorized collaborator the goal, relevant context, bounded files/scope, constraints, expected output, and any shared-worktree cautions. Keep the collaborator's work subordinate to the selected Plan task.
4. Wait for completion when the user expects coordinated work to continue. Read the actual changed files, commands, and test output.
5. Independently inspect the result against the selected task and repository rules. Resolve integration conflicts without discarding existing changes; rerun relevant checks after integration.

## Output

Report the delegated scope, received result, independently verified findings, integration changes, and remaining work. A collaborator's summary alone is not acceptance evidence.
