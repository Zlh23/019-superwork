---
name: superwork-action-project-context
description: Collects the current Superwork project, Plan, documents, source locations, Git state, and existing test status before a project action. Use at the start of project implementation, review, UI, performance, or release work.
---

# Project Context Action

## Inputs

The user request, repository path, and requested scope.

## Procedure

1. Use the known project key or resolve it with `list_projects` if needed. For an existing task ID, start with `read_task_context`. For a known document ID, use `read_entity`. Use `search_project` when the request describes a record by topic.
2. Read the Roadmap when finding or registering work or when the request asks about the plan. Read the project map and diagnostics for structure or relationship questions that need them. Follow source references when the answer depends on implementation.
3. Before changing the project, inspect the relevant worktree changes and the applicable project rules. Read test status or run history when the request or acceptance criteria depend on it. Read the branch and Tag history when investigating Git, comparing versions, or preparing delivery.
4. For a repository without Superwork records, use available repository context. Use the document bootstrap action when the user asks to initialize those records.

## Resume a task without chat history

1. Resolve the project key with `list_projects` if necessary. With a known current task ID, call `read_task_context` directly. For a description, use `search_project` with current plan scope, check the current Roadmap index and verify candidates against task details. A missing ID may belong to a published version. Never silently substitute a similarly named task.
2. Read the goal, milestone, explicit references and each acceptance criterion. Use `read_entity` for truncated or decision-critical documents and `read_project_task` with paged evidence for omitted entries. Missing references and unreadable test targets are gaps. Do not guess ownership from changed files.
3. Match each criterion to recorded evidence and its scope. Compare historical results with current test state and source revision. A completed task with stale tests remains recorded as completed, with current verification outstanding. Separate verified outcomes, unverified claims and work that was never performed. No test target means no automated conclusion.
4. Use `read_document_relations` for registered callers and providers. A Feature's owner provides context only. Check the actual caller before attributing a call to the Feature. No recorded edge does not establish absence of impact.
5. For design questions, use `query_decision_sources` after candidate discovery. Read source fields and follow pagination. Check the original task, section or local Tag at its recorded commit. Separate proposals, past decisions and current agreements. Cite version or workspace, record ID and a short original passage for each claim. If only the outcome is recorded, explicitly state that the reasoning or alternatives were not recorded. Report missing history and search scope. Never infer adoption from task status alone.
6. Identify the next authorized action from the first unmet criterion or verification gap. Refer to `superwork-flow-router` for the workflow. If identity or intent remains ambiguous, ask a focused question. No separate handoff artifact is needed.

## Output

Return the records and evidence needed for the request, with any gaps that materially affect the result.
