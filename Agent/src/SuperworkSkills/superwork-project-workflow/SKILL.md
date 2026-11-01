---
name: superwork-project-workflow
description: Use when implementing, modifying, or extending code or documents in a 019 Superwork project. Covers planning order, document contracts, MCP patches, and verification.
---

# Superwork Project Workflow

Use this workflow when working in a repository that has a `.Superwork/` directory. Superwork documents are the shared, persistent description of the project; use them together with the real source code so plans, architecture, and implementation stay aligned.

## Start with the project snapshot

1. Identify the project's root directory name. For this repository, the MCP `projectKey` is `019-superwork`; it is not the display name `019 Superwork`.
2. Read `read_project_map` for Environment/Domain names and diagnostic counts. Pass `scope: { kind: "environment" | "domain", id }` to expand the relevant entity index; use `includeGraph: true` for relationship work and `includeDiagnostics: true` when reviewing full diagnostics.
3. Read the one item you need with `read_entity`. Use target `{ "kind": "project", "id": "project" }`, `{ "kind": "environment", "id": "<environmentId>" }`, `{ "kind": "domain", "id": "<domainId>" }`, or a Data/Feature/Interface target with its `domainId` and entity `id`. Set `includeContext: true` when the task needs related Interface bindings and diagnostics in the same response.
4. Read the relevant source files before describing or changing behavior. The documents explain intent and structure; source code is the authority for what currently runs.

## Plan before changing Features

Do not start a project change by editing a Feature or source code. Follow this order for every substantive task:

1. **Reconcile the Roadmap first.** Read the project Roadmap and identify how the requested work supports the project's purpose, current shape, and long-term direction. Update the Roadmap fields first when the request changes or clarifies that durable project-level record. Keep one-off implementation steps out of the Roadmap.
2. **Write the active Launch Plan.** Before changing Features, add or update version tasks in `launchPlans.current.tasks`. Each task has a stable ID, deliverable details, concrete acceptance criteria, status, relevant test targets, and optional manual acceptance evidence. Keep a task focused on one outcome; do not create a second checklist for implementation steps. Link automated checks to existing Project, Environment, Domain, or Interface test scopes; their actual outputs and commit belong to the test-run records. Do not use the task evidence field as a copy of automated test output. Keep each task specific enough that another Agent can execute and assess it without inferring missing decisions.
3. **Align Features and tests to the approved plan.** Only after the Roadmap and active Launch Plan are aligned, update the relevant Feature descriptions and test-suite definitions. Keep Feature scope consistent with the plan; do not use Features as a substitute for deciding project direction or planning the work.
4. **Implement and verify.** Change source in its owning Domain, run the checks required by the task, and collect concrete output or review evidence. Do not mark a test as passed based on intent, document edits, or an empty diagnostics list.
5. **Return to the same Launch Plan to close the work.** Re-read `launchPlans.current`, compare each task's acceptance criteria with the actual result, and update its status and concise manual acceptance evidence. Keep automated test output in its test-run record and verify its commit and target. Mark only proven work complete. Record material deviations, failed checks, and remaining work on the relevant task; do not leave a plan claiming success when the evidence does not support it.

## Understand the document hierarchy

- **Project** describes the goal, startup instructions, Environment list, and project-level Environment communication graph.
- **Environment** is a deployable or operational boundary. Its folder at the project root must have exactly the same name as the Environment document. Source code is stored under `<Environment>/src/<Domain>/`.
- **Domain** describes one cohesive responsibility inside an Environment. Its source directory is `<Environment>/src/<Domain name>/`.
- **Data** describes a stable shape of information owned by a Domain.
- **Feature** describes one behavior or responsibility. Use several specific Features when a Domain has distinct capabilities; document behavior and constraints in its detail sections.
- **Interface** is a contract between a caller and the Domain that defines it. Keep the title concise, the subtitle tied to the real method or route, and the input/output/description accurate to the implementation. Each operation row has a `name` shown as its title and a concise `description` shown in a floating tooltip on hover, plus input/output pseudocode and concrete examples in their hover tooltips.

## Keep relationships truthful

- Do not invent Domains, Interfaces, callers, methods, routes, or source paths to make a diagram look complete.
- Create an Interface for a real cross-Domain contract. An Interface may be an aggregate contract with several related operations: for a cohesive component API used across one Domain boundary, keep the components in one Interface and give each component/API its own operation row with its own description, input, output, and examples. Do not split every component into a separate Interface just because it is a separately named component. Keep unrelated capabilities or protocols as separate Interfaces. Type-only imports, private helpers, and same-Domain calls remain implementation details.
- When an aggregate component Interface accepts callbacks registered by its caller and invokes them during interaction, keep those callbacks in the component operation's input contract and description. Mark that Interface binding `bidirectional: true` so its existing Interface edge gets arrowheads at both ends; do not add a second `callbackRelations` edge for the same component contract. The double arrow describes this callback-bearing Interface, not a second API or a dependency cycle.
- “Environment 外部”是相对单个 Environment 而言，不等于项目外部。若调用方属于项目内另一个 Environment，Interface caller 应填写实际调用 Domain；该通信只在定义 Environment 图框外显示边界标签，并且不重复显示为定义 Domain 内的 Interface 节点。只有真正位于项目之外的调用方才登记在 `projectGraph.externalEnvironments`。不要把 Agent Skill 文档误当成项目外调用方。
- Keep each cross-Domain Interface at its actual boundary and record its defining Domain and real caller. Use operation rows for the methods/components that belong to that cohesive contract; do not bundle unrelated capabilities or protocols into one Interface.
- When another Domain or an external Environment calls a real Interface, declare that Interface in the defining Domain and link the exact stable Interface ID in `projectGraph.interfaces` with the actual caller.
- The project graph connects Environments. The Environment graph shows its Domains and its incoming/outgoing boundary Interfaces. An external caller belongs in `projectGraph.externalEnvironments`, not in the list of internal Environment documents.
- Resolve mismatches between source, Domain Interface contracts, and graph declarations. Read the diagnostics returned with the snapshot after updating.

## Project rules and test records

- Read the `ProjectValidation` Domain when checking whether a project follows its directory, source, documentation, and graph rules.
- Keep one test suite for every Interface and cover every operation row inside that suite. Maintain separate Domain-level tests and project-wide tests; link targets by their existing stable IDs.
- Use MCP `run_project_tests` after focused changes; choose Interface, Domain, Environment, or Project. Use the returned failure previews first, then `read_project_test_run` with `testId` for one case. Set `includeRaw: true` only when the preview lacks evidence; it requires a `testId`.
- A test record describes its method and pass criteria. Do not create line-range or source-hash claims, and do not require a one-to-one relationship between tests and Features.
- Record results in the test Feature's `执行记录` section. Use the release-gate format: `状态：...`, `日期：YYYY-MM-DD`, `Git commit：<40 位 SHA>`, and `证据：<command output, CI result, or source review evidence>`. Only set `通过` when evidence from the tested commit supports it. A missing or incomplete record means `未验证`.
- The Test window displays persisted results and the current Tag gate state. It does not run tests or infer success from a clean diagnostics panel.
- Before creating or pushing a GitHub Tag, ensure every `test-*` Feature has a complete `状态：通过` record from one commit, no source/configuration changes followed that tested commit, and the working tree is clean. Use `cd Core && npm run release:tag -- <tag>`; it reruns `typecheck`, `lint`, and the full test suite before creating and pushing an annotated Tag. GitHub's `Quality gates` status check must also be required by a Tag ruleset for `alpha-*` and `v*` patterns.

## Read and change source safely

- Keep each source file inside its owning Domain directory: `<Environment>/src/<Domain>/...`.
- Use the source tree and document source inventory to locate files, then inspect the actual file before writing. Do not copy source code into `.Superwork` documents.
- The project-document MCP tools read and update `.Superwork` JSON; the Roadmap MCP tools read and patch `.Superwork/roadmap.json`. Neither edits source files. Make source changes in the repository and update documentation separately when behavior or architecture changes.
- Keep root-level project entries to hidden metadata, Environment folders, and the existing Agent Markdown instructions.

## Update Superwork documents through MCP

Use the local Streamable HTTP MCP endpoint at `http://127.0.0.1:9664/api/mcp`; discover current tools and argument schemas from MCP instead of relying on copied inventories. Use `search_project` to locate relevant project documentation, plans, contracts, and source paths; treat results as navigation hints, then read the authoritative entity and selected source before making a change. Search indexes source paths only and does not load source bodies or request GitHub. Semantic retrieval uses `SUPERWORK_EMBEDDING_BASE_URL` and optionally `SUPERWORK_EMBEDDING_API_KEY`; configure the service URL and credentials in Core's runtime environment. Use `read_project_map`/`read_entity` for focused reads and `apply_project_patch` for document updates. `set_field` changes one entity field; `set_entity_item_fields` changes one Data field, Feature section, or Interface operation by its key. Existing Interfaces and graph bindings are synchronized by Core. Roadmap uses `read_project_roadmap` and `apply_project_roadmap_patch`; Launch Plan version history uses `list_project_launch_versions` and `read_project_launch_plan`; testing uses `run_project_tests`, `list_project_test_runs`, `read_project_test_run`, and `resolve_test_review`.

Roadmap and Launch Plans live in `.Superwork/roadmap.json` schema version 4. The project-level `roadmap` has `purpose` and `tasks`; each task has a stable unique slug `id`, `title`, `details`, and `status` (`planned`, `in_progress`, or `completed`). Roadmap tasks describe durable project outcomes, not work selected for one release. There is exactly one working Launch Plan at `/launchPlans/current`, containing `summary`, `overview`, and `tasks`. Each Launch Plan task has a unique stable slug `id`, `title`, `details`, at least one `acceptanceCriteria` item, a `status`, zero or more `testTargets` that refer to existing Project/Environment/Domain/Interface test scopes, and `acceptanceEvidence` for concise manual review results only. Automated run output stays in test-run records, where scope and commit are recorded. Do not duplicate it into Launch Plan prose. Do not create separate pending plans or version-keyed Launch Plan entries. Publish the current workspace by creating its GitHub Tag; that Tag preserves the current Roadmap snapshot. After release, replace `/launchPlans/current` with the next version's working plan. `summary` is a meaningful version label of at most 12 Unicode characters; keep the fuller explanation in `overview`. The UI groups version tasks by status and shows each task's criteria, manual acceptance evidence, and the latest test result for its linked target. Every GitHub Tag subtitle uses that tag snapshot's Launch Plan `summary`; an absent historical snapshot is shown as unrecorded.

Use `read_project_roadmap` to inspect the structured document. Update small parts with `apply_project_roadmap_patch` JSON Patch operations (`add`, `replace`, `remove`) and JSON Pointer paths such as `/roadmap/purpose`, `/roadmap/tasks/-`, `/roadmap/tasks/0/status`, `/launchPlans/current/summary`, `/launchPlans/current/tasks/-`, or `/launchPlans/current/tasks/0/acceptanceCriteria/-`. Give Roadmap and Launch Plan tasks unique stable slugs and use only the three defined status values. Keep each Launch Plan `summary` meaningful and within 12 characters; put its fuller version context in `overview`. Do not send the whole document for ordinary edits. A GitHub Tag preserves the `roadmap.json` snapshot at its commit; historical plans are read from that snapshot, preferring a key matching the Tag and otherwise using its `current` plan.
Core applies each patch to the latest document in its per-project queue and returns changed document IDs, operation count, and diagnostic counts. Submit related changes in one patch; use `set_entity_item_fields` instead of resending an entire operation/section/field array. `set_external_environments` and `set_callback_relations` replace their respective lists; use `add_domain`/`remove_domain` for Domain lifecycle, and `upsert_entity` with an exact Interface binding for Interface changes. The patch API accepts neither arbitrary paths nor whole project documents. Use `read_entity` with `includeContext: true` or `read_project_map` with `includeDiagnostics: true` when diagnostic details are needed.
