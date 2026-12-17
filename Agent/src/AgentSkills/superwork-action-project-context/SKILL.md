---
name: superwork-action-project-context
description: Collects the current Superwork project, Plan, documents, source locations, Git state, and existing test status before a project action. Use at the start of project implementation, review, UI, performance, or release work.
---

# Project Context Action

## Inputs

The user request, repository path, and requested scope.

## Procedure

1. Confirm the repository and project key; inspect `git status`, recent commit, and existing diffs without discarding them.
2. Check whether `.Superwork/project.json` exists. When it exists, use the project's MCP for document context. If the request describes behavior in natural language, refers to a prior decision/task, or does not identify the relevant entity by stable ID, call `search_project` early to discover likely Project, Roadmap, Feature, Interface, or source-path records. Search with the user's wording and, when useful, a second paraphrase; narrow with `types`, `scope`, or `planScope` only when that filter matches the request. Then read the returned Roadmap task/entity and its authoritative record before acting. For an exact stable ID or already-known target, read it directly without an unnecessary search. Search is a navigation and recall tool: it does not prove completeness, replace `read_project_map`/diagnostics for structural audits, or replace reading the full entity before editing. When the project exists, also read the current map and diagnostics, current Roadmap/Plan, and the relevant entity records. When `.Superwork/project.json` is absent, report that no project records or Plan exist and inspect repository-level context without pretending to have read them. If the user wants this existing codebase documented, hand off to `superwork-action-project-document-bootstrap`.
3. Read the applicable reusable workflow/action Skills under `Agent/src/AgentSkills/` and the relevant ProjectValidation records. Skills are the documented source content of the Agent Environment, which represents external Agents rather than an internal runtime. For a source claim, locate the actual source and caller.
4. Read current test status and recent run summaries where available. Distinguish untested/stale evidence from a failure and from an old pass.

## Resume a task without chat history

1. Resolve the project key with `list_projects` if necessary. With a known current task ID, call `read_task_context` directly. For a description, use `search_project` with current plan scope, check the current Roadmap index and verify candidates against task details. A missing ID may belong to a published version. Never silently substitute a similarly named task.
2. Read the goal, milestone, explicit references and each acceptance criterion. Use `read_entity` for truncated or decision-critical documents and `read_project_task` with paged evidence for omitted entries. Missing references and unreadable test targets are gaps. Do not guess ownership from changed files.
3. Match each criterion to recorded evidence and its scope. Compare historical results with current test state and source revision. A completed task with stale tests remains recorded as completed, with current verification outstanding. Separate verified outcomes, unverified claims and work that was never performed. No test target means no automated conclusion.
4. Use `read_document_relations` for registered callers and providers. A Feature's owner provides context only. Check the actual caller before attributing a call to the Feature. No recorded edge does not establish absence of impact.
5. For design questions, use `query_decision_sources` after candidate discovery. Read source fields and follow pagination. Check the original task, section or local Tag at its recorded commit. Separate proposals, past decisions and current agreements. Cite version or workspace, record ID and a short original passage for each claim. If only the outcome is recorded, explicitly state that the reasoning or alternatives were not recorded. Report missing history and search scope. Never infer adoption from task status alone.
6. Identify the next authorized action from the first unmet criterion or verification gap. Refer to `superwork-flow-router` for the workflow. If identity or intent remains ambiguous, ask a focused question. No separate handoff artifact is needed.

## Output

Return the project key, current Plan/task, relevant records and source paths, diagnostics, test freshness, existing worktree changes, and any missing context that materially blocks the requested action.
