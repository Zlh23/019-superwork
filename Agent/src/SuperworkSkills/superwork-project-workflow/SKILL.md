---
name: superwork-project-workflow
description: Use when an Agent needs to understand, navigate, update, or extend a project managed by 019 Superwork. Teaches the project's Environment, Domain, Feature, Interface, source, and MCP conventions.
---

# Superwork Project Workflow

Use this workflow when working in a repository that has a `.Superwork/` directory. Superwork documents are the shared, persistent description of the project; use them together with the real source code so plans, architecture, and implementation stay aligned.

## Start with the project snapshot

1. Identify the project's root directory name. For this repository, the MCP `projectKey` is `019-superwork`; it is not the display name `019 Superwork`.
2. Read the compact document index with `read_project_map`. It contains hierarchy and entity IDs/titles, graph bindings, diagnostics, and current document revisions without returning full JSON files.
3. Read the one item you need with `read_entity`. Use target `{ "kind": "project", "id": "project" }`, `{ "kind": "environment", "id": "<environmentId>" }`, `{ "kind": "domain", "id": "<domainId>" }`, or a Data/Feature/Interface target with its `domainId` and entity `id`.
4. Read the relevant source files before describing or changing behavior. The documents explain intent and structure; source code is the authority for what currently runs.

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

## Read and change source safely

- Keep each source file inside its owning Domain directory: `<Environment>/src/<Domain>/...`.
- Use the source tree and document source inventory to locate files, then inspect the actual file before writing. Do not copy source code into `.Superwork` documents.
- The Superwork MCP only reads or writes `.Superwork` JSON; it does not edit source files. Make source changes in the repository and update documentation separately when behavior or architecture changes.
- Keep root-level project entries to hidden metadata, Environment folders, and the existing Agent Markdown instructions.

## Update Superwork documents through MCP

Use the local Streamable HTTP MCP endpoint at `http://127.0.0.1:9664/api/mcp`. Connect with the MCP client; do not replace Streamable HTTP with stdio or legacy HTTP+SSE. The available tools are:

- `list_projects` finds available projects and returns their directory keys.
- `read_project_map` returns a compact hierarchy, graph bindings, diagnostics, and revisions.
- `read_entity` returns one requested entity and the revision of its containing document.
- `apply_project_patch` changes selected fields, replaces callback relationship records, adds/removes Domains, or updates individual Data/Feature/Interface entities by stable ID. It never accepts arbitrary paths or a complete project JSON document.

Before writing, take the revision for each affected existing document from `read_project_map` or `read_entity` and pass it in `expectedRevisions`. A conflict means another writer changed the same document: read the affected entity again, reconcile, and retry. `set_field` is restricted to supported fields. `set_external_environments` updates the external actors in the project graph; use it in the same patch as an Interface binding that references a new external actor. `set_callback_relations` replaces explicit symmetric Domain-pair links when collaboration has no corresponding Interface contract; do not use it to duplicate callbacks already included in an aggregate component Interface. `add_domain` requires the Environment and project document revisions and adds the Domain to both the Environment list and project graph in the same patch. `remove_domain` requires its Domain, Environment, and project revisions and only removes an empty, unreferenced Domain. `upsert_entity` and `remove_entity` operate on one Data, Feature, or Interface by ID; an Interface upsert must include its defining Domain and caller list, and may set `interfaceBinding.bidirectional` when callbacks registered by the caller are part of that Interface. Core updates the matching project graph binding in the same patch. Removing an Interface also removes that binding.

Submit related changes in one `apply_project_patch` call. For example, changing a Domain introduction uses `{ "op": "set_field", "target": { "kind": "domain", "id": "project-explorer" }, "field": "intro", "value": "..." }`. Core applies all changes under the project's write lock, checks revisions, validates the resulting documents and graph, and commits the batch atomically. The patch API does not accept filesystem paths or whole-document replacement.

After a successful update, read `read_project_map` again and check its errors and warnings. Fix mismatched folder names, missing Domain source directories, invalid Interface references, and other diagnostics before considering the documentation complete.
