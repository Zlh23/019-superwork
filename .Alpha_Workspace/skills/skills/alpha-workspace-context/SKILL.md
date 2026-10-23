---
name: alpha-workspace-context
description: Teach agents the Alpha Workspace model and retrieve task-specific context from any selected Alpha Workspace project through MCP. Use when an agent needs to understand a project's Environment, Domain, Aspect, Feature, interface, warnings, or source ownership without relying on repository-specific documentation.
---

# Alpha Workspace Context

## Alpha Workspace model

- **Project** identifies one managed product/repository. It owns project metadata, Environments, and source ownership.
- `target=demo` selects the Demo contained by the same Alpha Workspace Project; it is not a separately registered Project. `target=main` and `target=demo` scope MCP reads and writes to `Environment.scope=main` and `scope=demo` respectively. Demo source lives under `.Demo/<Environment>/`.
- **Environment** is a runtime, dependency, or delivery boundary. It records `scope` and an `overview` with `description`, `dependencies`, `communication`, and `startup`; those are independent data fields, even when their content uses Markdown.
- **Domain** groups a coherent responsibility inside an Environment. It has a description, interfaces, and Aspects.
- **Aspect** is an implementation and acceptance unit inside a Domain. It owns Feature Groups and declares the interfaces it implements.
- **Feature Group** is only a category for related Features; it is not a parent Feature or recursive structure.
- **Feature** states a capability the target project has or is intended to have. `summary` is the clear title; `descriptionMarkdown` defines behavior, detail, and boundaries. Optional `isFuture` is `true` only for a future placeholder; missing or `false` means current. Do not store work history or agent activity as a Feature.
- **Interface** is a public callable or shared data contract belonging to a Domain. `sig` is its stable name; `markdown` documents purpose, inputs, outputs, and error/warning behavior (or the shared data shape). An implementing Aspect lists the exact same signature in `implementedInterfaces`.
- **Source ownership** maps each project-relative POSIX source file to a SHA-256 and complete, non-overlapping line ranges. Every range is directly owned by one current Feature or one Domain Interface; Aspect is only the grouping and aggregate-statistics level. Ownership is a documentation link and never creates, deletes, or changes source files.

The common shape is `Project → Environment → Domain → Aspect → Feature Group → Feature`. Interfaces belong to Domains and are implemented by Aspects; source ownership links each real file's line ranges directly to Features or Interfaces, while Aspect only groups those claims.

### Document shape

Use the target project's live MCP schema as the final authority. The current document shape is:

```text
Project
  schemaVersion, name, summaryMarkdown, versionLabel, versionHistory
  environments[]
    name, scope, overview { description, dependencies, communication, startup }
    domains[]
      name, introMarkdown, aspects[], interfaces[]
        aspects[]: aspect, featureGroups[], implementedInterfaces[]
          featureGroups[]: title, features[]
            features[]: summary, descriptionMarkdown, isFuture?
          interfaces[]: { sig, markdown, implementation?: { path, line } | null }
  sourceOwnership: { [projectRelativePosixPath]: { sha256, claims[] } }
    claims[]: { owner: FeatureOwner | InterfaceOwner, ranges: [[startLine, endLine], ...] }
    FeatureOwner: { kind: "feature", aspect, groupTitle, featureSummary }
    InterfaceOwner: { kind: "interface", aspect, signature }
  versionHistory: { agentRules[], entries[] }
```

Use exact field names when reasoning about or calling MCP. Do not confuse `summaryMarkdown` (Project summary), `introMarkdown` (Domain description), Feature `summary` (short capability statement), and Feature `descriptionMarkdown` (full behavior and boundaries). Environment overview fields are separate: `description` explains the Environment's purpose, `dependencies` its required systems/libraries, `communication` its connections and protocols, and `startup` how that Environment is run. Empty required operational details should remain visible as document warnings rather than being invented.

### Modeling rules

- Put product-wide identity and intent at Project level; do not repeat the full product description in every lower layer.
- Create an Environment only for a meaningful runtime, dependency, or delivery boundary. Keep `scope` consistent with the target project schema.
- Put each cohesive responsibility in one Domain. Domain names are unique across the Project. Public or agent-callable operations belong to the Domain's `interfaces` list.
- Split a Domain into Aspects that can be implemented and accepted independently. An Aspect is the home for its Feature Groups and exact interface signatures it implements.
- Every Feature belongs to a Feature Group. A Feature Group is a descriptive category, has at least one Feature, and is not recursively nested. Each Feature has a clear sentence-like `summary` and meaningful `descriptionMarkdown`; the detail describes intended product behavior, not work history.
- Interface `sig` is the stable callable name. Its Markdown must make purpose, input, output, and error/warning behavior understandable. The implementing Aspect's `implementedInterfaces` must match the signature exactly. `implementation` is optional; when present, its source line must be directly claimed by the same Interface.
- A dependency that crosses a Domain boundary is part of the provider Domain's public contract. When code in one Domain imports a callable or shared type from another, record that contract in the provider Domain and link its implementing Aspect. Keep same-Domain helpers private; an `export` keyword alone does not make a symbol a Domain interface.
- A source file's claims must cover every current line exactly once using positive, closed `[startLine, endLine]` ranges. Ranges may split across Features or Interfaces but may not overlap or leave gaps. Each file record stores its last-confirmed SHA-256; hash drift is a warning that requires reviewing ownership before explicitly updating the hash. An Aspect aggregates the claims of its Features and Interfaces for display and statistics; it is never a direct owner. Missing or stale ownership is resolved through MCP, not by deleting source or editing project JSON.
- Alpha does not promise data or tag compatibility. An older Alpha tag whose schema cannot be read is unsupported and must be identified as such; do not add compatibility adapters or silently reinterpret old ownership. Use `version_history` MCP for the structured version history and its per-version Agent guidance.
- On a successful MCP call, inspect the returned structured `state` (`project`, `target`, and `warnings`) as well as the requested payload. If a client renders only text content, inspect its structured result metadata before concluding `state` is absent. Use `state.warnings` as document validation feedback; a warning does not automatically mean the MCP operation failed.

### Demo and Main responsibility boundary

- Demo Agent passes the host project (currently `010-my-alpha-workspace`) with `target=demo` on every MCP operation. It sees and changes only `scope=demo` records and `.Demo/` source; the host project identity does not grant permission to use `target=main`.
- Evaluate a Demo only against its own confirmed target and acceptance criteria. Lack of Main integration, production readiness, adoption, or migration is not a Demo gap unless the user explicitly included it in that target.
- Demo Agent does not decide whether a Demo result should be adopted and does not implement or migrate it into Main. When the user approves adoption, Demo Agent hands off the confirmed behavior and evidence; Main Agent owns any separate Main project change.
- Demo repository routine work stays on `main`; do not create parallel feature branches unless the user explicitly asks.

## Interface

**Name:** `alpha-workspace-context`

**Input:** The target project identifier selected by the user or task configuration, the user's task/question, and any known Environment, Domain, Aspect, interface signature, or source path.

**Output:** Relevant target-project MCP documents and source ownership, applicable model interpretation, current MCP warnings, and any unresolved scope ambiguity.

## Workflow

1. Treat the user's account of symptoms, wishes, and desired outcome as product intent, not yet as an implementation specification. Identify the intended observable behavior and any boundaries that are still unclear.
2. Take the host project identifier and `target` (`main` or `demo`) from the user or task configuration. Never substitute the current repository's project identifier or a tool default. MCP may default `target` to `main`, but Agents must always pass the selected target explicitly. If either value is missing, ask which managed project and target are in scope before reading or writing project data.
3. When the task asks where a capability or document lives, or its exact path is unknown, call MCP `search` first with the user's keywords or text fragment. Pass the host project as `project` and the selected `main`/`demo` as `target`; use the optional entity filter to narrow results. Search returns ranked matches with paths and excerpts, and a matched Feature includes its summary and detail. Read only the relevant returned path next; do not enumerate or read every Feature first. Call `status`/`state` when current warnings are needed.
4. Before the first write in a task, inspect the current input schema for the exact tool and action, including path format and payload types. For source ownership, `create`/`update` requires the complete claim list for a file, with direct Feature/Interface owners and all ranges. Do not infer an argument from an older schema. If MCP rejects a payload, use its returned error to correct the specific argument once; stop and report repeated schema failures instead of guessing.
5. Before any implementation request—including debug, small bug fixes, and UI presentation adjustments—route through `alpha-workspace-change`. It decides whether the Feature changes or remains the acceptance contract, and requires the appropriate MCP read/write and read-back before code. Do not let code search or an inferred fix replace this Feature step.
6. For a purely internal refactor with no behavior change, identify the Feature that remains accurate and state that its contract is unchanged before implementation.
7. Use Alpha Workspace MCP `search` to locate documented concepts, Features, interfaces, and source-ownership paths. Treat its exact target-scoped path as the navigation result. Search repository source only after the owning concepts are known; source search inspects implementation consumers and does not replace document search or invent project structure.
8. Exclude Features marked `isFuture=true` from current implementation scope, acceptance criteria, and defect findings. Missing or `false` means current. Only bring a future Feature into current scope when the user explicitly activates it; update it to `isFuture=false` through MCP and read it back first.
9. Return a concise context map: user goal → Feature delta or unchanged Feature → Environment → Domain → Aspect/Feature Group/Feature → relevant Interfaces → directly claimed source paths/ranges. Include warnings that affect the task.
10. If the intended outcome is ambiguous, an expected Feature is missing, or current documentation conflicts with the user's latest direction, report the specific gap before dependent edits.

This Skill is read-only. Use `alpha-workspace-change` as the implementation contract gate, `alpha-workspace-design` to structure a Main target project, `alpha-workspace-refactor` for bounded Main implementation, and `alpha-workspace-review` for independent verification. Demo implementation remains with Demo Agent under `target=demo`.

**Caller boundary:** The caller must pass the explicit host `project` and `target`; this Skill neither chooses either value nor grants cross-target access. Demo Agent uses `target=demo` and may not use `target=main`. Main and Sub Agents use `target=main` unless the user explicitly routes work to the Demo Agent.
