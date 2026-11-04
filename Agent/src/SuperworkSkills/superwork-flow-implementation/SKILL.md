---
name: superwork-flow-implementation
description: Implements an authorized Superwork project change while keeping the current Plan, project records, source, and verification aligned. Use when the user asks to build, change, or fix project behavior.
---

# Project Implementation Flow

1. Load `superwork-action-project-context` to identify the project, current Plan, relevant records, source, tests, and existing worktree changes. If the request is to document an existing codebase and `.Superwork/project.json` is absent, load `superwork-action-project-document-bootstrap` to establish and complete the project records before continuing implementation.
2. Read ProjectValidation's `project-validation-rules` and applicable test definitions. Treat those records as the project's policy authority.
3. Before changing Features or source, use `superwork-action-document-patch` to add or refine the current Plan task, acceptance criteria, related documents, and test targets.
4. Use `superwork-action-relationship-trace` when the change crosses Domain or Environment boundaries. Align the real contract, caller, and project graph before implementation.
5. Use `superwork-action-source-change` for code, configuration, dependency, or Skill source edits. Use `superwork-action-document-patch` for Superwork records; never edit `.Superwork` files directly.
6. Use `superwork-action-test-evidence` for scoped checks and failure analysis. Use `superwork-action-screenshot-qa` when the change affects visible behavior.
7. If a check exposes a defect, return to the relevant record/source step, fix it, and rerun affected checks.
8. Revisit the same Plan task. Record only evidence actually collected and close the task only when its acceptance criteria are met.

## Output

Summarize the changed behavior, files or records, verification evidence, remaining failures, and whether the Plan task is complete. Do not imply that a historical pass verifies the current source state.
