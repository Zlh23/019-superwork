---
name: superwork-action-project-context
description: Collects the current Superwork project, Plan, documents, source locations, Git state, and existing test status before a project action. Use at the start of project implementation, review, UI, performance, or release work.
---

# Project Context Action

## Inputs

The user request, repository path, and requested scope.

## Procedure

1. Use the known project key or resolve it with `list_projects` if needed. Start with `read_task_context` for a known task ID, `find_project_work` for a work request described by topic, and `read_entity` for a known document ID. Use `search_project` for general document searches.
2. Read the Project entity and inspect its `workflows` collection as part of project context. If a guide is missing, empty, incomplete for a primary flow, or outdated for a behavior/Skill change, proactively complete it through `superwork-action-document-patch` using source evidence; do not wait for a separate request. Preserve unaffected guides and do not invent unsupported flows. Read the Roadmap when finding or registering work or when the request asks about the plan. Read the project map and diagnostics for structure or relationship questions that need them. Follow source references when the answer depends on implementation.
3. Before changing the project, inspect the relevant worktree changes and the applicable project rules. Read test status or run history when the request or acceptance criteria depend on it. Read the branch and Tag history when investigating Git, comparing versions, or preparing delivery.
4. For a repository without Superwork records, use available repository context. Use the document bootstrap action when the user asks to initialize those records.

## Resume a task without chat history

1. For a description, use `find_project_work` to see the relevant tasks and their milestone status in one call. Open the selected task with `read_task_context`. Read the full Roadmap only if the candidate list leaves a relevant ambiguity. A missing ID may belong to a published version.
2. Use the task's goal, acceptance criteria, and reference IDs. Ask `read_task_context` for `include: ["documents", "tests", "evidence"]` with only the sections needed. Use `read_entity` for a single full document and `read_project_task` to page older evidence.
3. Match each criterion to recorded evidence and its scope. Compare historical results with current test state and source revision. A completed task with stale tests remains recorded as completed, with current verification outstanding. Separate verified outcomes, unverified claims and work that was never performed. No test target means no automated conclusion.
4. Use `read_document_relations` for registered callers and providers. A Feature's owner provides context only. Check the actual caller before attributing a call to the Feature. No recorded edge does not establish absence of impact.
5. For design questions, use `query_decision_sources` after candidate discovery. Read source fields and follow pagination. Check the original task, section or local Tag at its recorded commit. Separate proposals, past decisions and current agreements. Cite version or workspace, record ID and a short original passage for each claim. If only the outcome is recorded, explicitly state that the reasoning or alternatives were not recorded. Report missing history and search scope. Never infer adoption from task status alone.
6. Identify the next authorized action from the first unmet criterion or verification gap. Refer to `superwork-flow-router` for the workflow. If identity or intent remains ambiguous, ask a focused question. No separate handoff artifact is needed.

## Output

Return the records and evidence needed for the request, with any gaps that materially affect the result.
