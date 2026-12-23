---
name: superwork-action-project-document-bootstrap
description: Builds useful Superwork documentation for an existing codebase that has no .Superwork project documents. Use after confirming the source project exists and its project document is absent; use the maintenance-review flow when documents already exist.
---

# Existing Project Documentation Bootstrap

Turn an existing repository into a readable, source-grounded Superwork project. Initialization creates only a validated structure; it does not discover the project's real behavior or complete its documentation.

## Inputs

- The repository path and project directory name used as `projectKey`.
- The user's goal for documenting the project, or the project purpose inferred from source and confirmed by available evidence.
- Access to the project's files and its configured Superwork MCP.

## Procedure

1. **Confirm the starting state.** Read repository guidance, preserve existing changes, inspect `git status`, and determine whether `.Superwork/project.json` exists. If it does, do not initialize over it; route to project maintenance review and patch the existing records. Confirm the MCP project key maps to this repository.
2. **Understand the product before naming its structure.** Inspect the entry points, main user flows, runtime configuration, external dependencies, data storage, API handlers and their callers, and available tests. Follow execution far enough to explain what a user does and what the system returns. Use focused searches and source reads; do not treat filenames or directory names as proof of business boundaries.
3. **Confirm the documentation scope.** Use the user's request to identify the records to create or update. Document bootstrap can proceed directly.
4. **Initialize only the structural skeleton.** If the project truly has no Superwork documents, call `initialize_project_documents` through the configured MCP with a user-meaningful purpose, usable startup instructions, actual Environments, their external dependencies, and evidence-based Domain boundaries. Use the repository directory name as `projectKey`. Do not hand-create or edit `.Superwork` JSON. Do not invent a placeholder Domain merely to make the map look populated.
5. **Complete each layer from observed behavior.** Re-read the initialized map and records through MCP, then add or refine:
   - **Project:** what users use it for, the main outcome, and how to start it; avoid turning this into a list of implementation technologies. Inspect the real user and Agent paths and populate `ProjectRecord.workflows` with complete descriptions for the project's primary flows. Do not leave the initialized workflow collection empty when the source supports documented flows.
   - **Environment and Domain:** who or what each part serves, its responsibility, runtime prerequisites, and where its boundary lies.
     - **Domain names:** use English for every Domain's formal `name`. Keep the `intro` and other explanatory content in the project's primary documentation language.
   - **Data:** the meaning, shape, constraints, lifecycle, and producer/consumer of important persisted or exchanged data.
   - **Feature:** coherent user-visible or operational capabilities and their observable behavior, including important state transitions and failure paths.
   - **Interface:** only real contracts. Trace each operation from its definition to its caller; document method/route, input, output, examples, validation, errors, side effects, and timing. In an operation row, `name` is the operation identifier and `input` contains only its parameters; for function-like operations, omit the function name and parentheses from `input` (for example, `name: "writeApplicationEvent"`, `input: "level, source, event, message"`). A full call expression belongs only in `inputExample`. The provider owns the Interface; record the actual caller and direction. Do not promote same-Domain function calls or type imports into interfaces.
6. **Check completeness semantically.** For every important flow, trace user action → caller → interface or local feature → state/data change → visible result. Include primary person and Agent workflows in `ProjectRecord.workflows`; each guide must state its trigger, prerequisites, ordered steps, relevant tools/commands, branch or failure handling, and completion condition. Revisit this collection when an existing project is found to have missing or stale guides. Ensure each recorded cross-Domain call has a provider-owned Interface and a real caller, and remove claims that source does not support. Keep project-specific policy in ProjectValidation rather than copying policy into Project, Domain, Feature, or this Skill.
7. **Read back and verify.** Re-read the changed records and project map through MCP. Resolve structural diagnostics, inspect graph bindings, and compare startup instructions and examples with the implementation. Report what was inspected and which checks ran. When the work already belongs to a code task, record the relevant result in that task.

## Quality bar

Someone who has not read the repository should be able to answer from the documents:

- What is the project for, and how does a normal user complete its main flow?
- What does each Environment and Domain own?
- Which data moves through the flow, and what do its fields mean?
- Which real Interface does each caller use, when, and what happens on success or failure?
- How is important state saved, restored, or lost on restart?

Prefer concrete behavior and meaningful examples over longer generic prose. If source evidence does not answer a question, leave that claim out and report the specific gap instead of guessing.

## Outputs

- Source-grounded Project, Environment, Domain, Data, Feature, and Interface records, limited to the parts the code actually has.
- A current Plan task with related documents and observed acceptance evidence.
- MCP diagnostics and relationship checks, plus an explicit list of unrun tests or unresolved source questions.
