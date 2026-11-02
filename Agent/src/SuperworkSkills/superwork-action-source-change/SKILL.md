---
name: superwork-action-source-change
description: Changes project source, UI, configuration, dependencies, or Skill files while preserving current work and matching the approved Plan. Use after the user authorizes implementation.
---

# Source Change Action

## Inputs

An approved implementation target, acceptance criteria, relevant source paths, and existing worktree state.

## Procedure

1. Inspect the existing implementation and callers before editing. Follow repository instructions and use an isolated worktree only when the task or repo workflow calls for one.
2. Make the smallest coherent change that satisfies the accepted behavior. Keep source changes in source files and Superwork changes in MCP patches.
3. Preserve unrelated user changes. Do not add old-version compatibility, aliases, migration paths, or dual-format parsing unless the user explicitly requests them.
4. Update or add focused tests when implementation behavior changes. Do not describe a code edit as verified before running the relevant checks.

## Output

List changed paths and behavior, relevant tests/checks still required, and known limitations. Keep changes inspectable for review.
