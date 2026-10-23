---
name: alpha-workspace-context
description: Teach agents the Alpha Workspace model and retrieve task-specific context from any selected Alpha Workspace project through MCP. Use when an agent needs to understand a project's Environment, Domain, Aspect, Feature, interface, warnings, or source ownership without relying on repository-specific documentation.
---

# Alpha Workspace Context

## Non-negotiable storage access rule

Never open, read, parse, or edit `.Alpha_Workspace/project.json` directly. Use this Skill to locate the selected Project and target, then use the registered Alpha Workspace MCP tools (`status`, `search`, `environment`, `domain`, `aspect`, `source_ownership`, `test_ownership`, and other relevant tools) for all project-document reads and writes. If MCP is unavailable, stop project-document operations and report the blocker; do not fall back to reading or editing the backing JSON. JSON does not support comments, so this rule is kept in the automatically loaded project `AGENTS.md` and this Skill rather than inserted as invalid JSON syntax.

## Alpha Workspace model

- **Project** identifies one managed product/repository. It owns project metadata, Environments, source ownership, test ownership, and structured version history.
- The current Alpha product version is `Alpha <major>.<minor>.<three-digit sequence>`; the corresponding Git tag is lowercase `alpha-<major>.<minor>.<three-digit sequence>` (possibly with a descriptive suffix). The user chooses the prefix, major, and minor; an Agent may choose only an unused sequence within that confirmed line. Read `versionLabel` and the latest `versionHistory` entry together, and inspect warnings for format or mismatch problems. Package SemVer is separate metadata.
- `target=demo` selects the Demo contained by the same Alpha Workspace Project; it is not a separately registered Project. The target scopes MCP records and all writes. The Demo Agent has a project-level standing, read-only allowance for Main context using `target=main`; Demo source lives under `.Demo/<Environment>/`.
- **Environment** is a runtime, dependency, or delivery boundary. It records `scope` and an `overview` with `description`, `dependencies`, `communication`, and `startup`; those are independent data fields, even when their content uses Markdown.
- **Domain** groups a coherent responsibility inside an Environment. It has a description and Aspects; callable contracts are represented by Interface Features in the implementing Aspect.
- **Aspect** is an implementation and acceptance unit inside a Domain. It owns Feature Groups; it does not maintain a separate interface list.
- **Feature Group** is only a category for related Features; it is not a parent Feature or recursive structure.
- **Feature** states a capability the target project has or is intended to have. `summary` is the clear title; `descriptionMarkdown` defines behavior, detail, and boundaries. Optional `isFuture` is `true` only for a future placeholder; missing or `false` means current. Do not store work history or agent activity as a Feature.
- **Interface** is a Feature specialization in the fixed `Interface` Feature Group of an Aspect. Its `summary` is the complete callable signature, its unique `title` is the user-readable name, and `descriptionMarkdown` documents purpose, inputs, outputs, and errors or warnings. `implementation: { path, line }` is optional. Interface Features inherit the general Feature rules.
- **Source ownership** maps each project-relative POSIX source file to a SHA-256 and complete, non-overlapping line ranges. Every range is directly owned by one current Feature, including Interface Features; Aspect is only the grouping and aggregate-statistics level. Ownership is a documentation link and never creates, deletes, or changes source files.
- **Test ownership** records each test file's SHA-256 and maps its test cases directly and uniquely to current Features, including Interface Features. Each claim records the real test name and declaration range; test case display metadata may also include a Chinese title, scenario, input, expected output, and evidence.

The common shape is `Project → Environment → Domain → Aspect → Feature Group → Feature`. An Interface is a Feature in the fixed `Interface` group rather than a separate Domain-level entity. Source and test ownership link files and ranges directly to Features; Aspect only groups those claims.

### Document shape

Use the target project's live MCP schema as the final authority. The current document shape is:

```text
Project
  schemaVersion, name, summaryMarkdown, versionLabel, versionHistory
  environments[]
    name, scope, overview { description, dependencies, communication, startup }
    domains[]: { name, introMarkdown, aspects[] }
      aspects[]: { aspect, featureGroups[] }
        featureGroups[]: { title, features[] }
          features[]: { summary, title?, descriptionMarkdown, isFuture?, implementation?: { path, line } | null }
  sourceOwnership: { [projectRelativePosixPath]: { sha256, claims[] } }
    claims[]: { owner: FeatureOwner, ranges: [[startLine, endLine], ...] }
    FeatureOwner: { kind: "feature", aspect, groupTitle, featureSummary }
  testOwnership: { [projectRelativeTestPath]: { sha256, claims[] } }
    claims[]: { owner: FeatureOwner, testName, range: [startLine, endLine], title?, scenario?, input?, expectedOutput?, evidence? }
  versionHistory: { agentRules[], entries[] }
```

Use exact field names when reasoning about or calling MCP. Do not confuse `summaryMarkdown` (Project summary), `introMarkdown` (Domain description), Feature `summary` (short capability statement), and Feature `descriptionMarkdown` (full behavior and boundaries). Environment overview fields are separate: `description` explains the Environment's purpose, `dependencies` its required systems/libraries, `communication` its connections and protocols, and `startup` how that Environment is run. Empty required operational details should remain visible as document warnings rather than being invented.

### Modeling rules

- Put product-wide identity and intent at Project level; do not repeat the full product description in every lower layer.
- Create an Environment only for a meaningful runtime, dependency, or delivery boundary. Keep `scope` consistent with the target project schema.
- Put each cohesive responsibility in one Domain. Domain names are unique across the Project. Public or agent-callable operations are documented as Interface Features in their implementing Aspect's fixed `Interface` Feature Group.
- Split a Domain into Aspects that can be implemented and accepted independently. An Aspect owns Feature Groups; do not create separate `interfaces` or `implementedInterfaces` fields.
- Every Feature belongs to a Feature Group. A Feature Group is a descriptive category, has at least one Feature, and is not recursively nested. Each Feature has a clear sentence-like `summary` and meaningful `descriptionMarkdown`; the detail describes intended product behavior, not work history.
- An Interface Feature's `summary` is its complete stable callable signature, `title` is its unique user-readable name, and `descriptionMarkdown` must make purpose, input, output, and error/warning behavior understandable. `implementation` is optional; when present, its source line must be directly claimed by that Feature.
- A dependency that crosses a Domain boundary is part of the provider Domain's public contract. When code in one Domain imports a callable or shared type from another, document it as an Interface Feature in an implementing Aspect of the provider Domain. Keep same-Domain helpers private; an `export` keyword alone does not make a symbol a cross-Domain interface.
- A source file's claims must cover every current line exactly once using positive, closed `[startLine, endLine]` ranges. Ranges may split across ordinary or Interface Features but may not overlap or leave gaps. Each file record stores its last-confirmed SHA-256; hash drift is a warning that requires reviewing ownership before explicitly updating the hash. An Aspect aggregates its Features' claims for display and statistics; it is never a direct owner. Missing or stale ownership is resolved through MCP, not by deleting source or editing project JSON.
- A test file's claims must point to real, unique test cases and current Feature owners, including Interface Features; each records a test name and closed declaration range. Test scenario titles must be concise Chinese descriptions of the test situation, not a repeated Feature name. Store complete test claims and hashes through `test_ownership` MCP.
- Alpha does not promise data or tag compatibility. An older Alpha tag whose schema cannot be read is unsupported and must be identified as such; do not add compatibility adapters or silently reinterpret old ownership. Use `version_history` MCP for the structured version history and its per-version Agent guidance.
- On a successful MCP call, inspect the returned structured `state` (`project`, `target`, and `warnings`) as well as the requested payload. If a client renders only text content, inspect its structured result metadata before concluding `state` is absent. Use `state.warnings` as document validation feedback; a warning does not automatically mean the MCP operation failed.

### Demo and Main responsibility boundary

- Demo Agent passes the host project (currently `010-my-alpha-workspace`) with `target=demo` for Demo reads and all writes, and changes only `scope=demo` records and `.Demo/` source. As a standing project rule, at intake, prototype, and iteration start it may proactively pass `target=main` to read the Main project baseline and relevant contracts/integration points; this does not require per-task approval. It may never write Main records or source. Main/Sub Agents do not gain permission to read Demo from the shared host project identity.
- Evaluate a Demo only against its own confirmed target and acceptance criteria. Lack of Main integration, production readiness, adoption, or migration is not a Demo gap unless the user explicitly included it in that target.
- Demo Agent does not decide whether a Demo result should be adopted and does not implement or migrate it into Main. When the user approves adoption, Demo Agent hands off the confirmed behavior and evidence; Main Agent owns any separate Main project change.
- Demo repository routine work stays on `main`; do not create parallel feature branches unless the user explicitly asks.

## Interface

**Name:** `alpha-workspace-context`

**Input:** The target project identifier selected by the user or task configuration, the user's task/question, and any known Environment, Domain, Aspect, interface signature, or source path.

**Output:** Relevant target-project MCP documents and source ownership, applicable model interpretation, current MCP warnings, and any unresolved scope ambiguity.

## 上下文范围与交接

- 默认只取回答当前任务所需的最小上下文；用 MCP 路径、Feature/Interface 标识和短摘要交接，不把全项目文档倾倒进主对话。
- 如果任务要求全量审查、整仓接手、跨多个独立责任单元实现或大量场景验收，先按 `alpha-workspace-flow` 的“长上下文分流与委派”判断是否拆分。此 Skill 负责定位和压缩上下文，不自行启动子 Agent。
- 子任务必须拿到足以独立工作的明确 project/target、Feature 契约、路径边界和验收要求；未读取的范围必须保持为未验证，不能用摘要代替覆盖证据。
- 主 Agent 整合委派结果时，应核对覆盖清单和工具可用性，并复核关键结论；上下文隔离不构成降低验收标准的理由。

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

This Skill is read-only. Use `alpha-workspace-change` as the implementation contract gate. Sub Agent owns substantive Main project work, including design, implementation, project/code refactor, review, and testing. Main routes requests, gathers user-only product or contract decisions, integrates cross-Domain results, and retains final acceptance. Local Agent may use only its tested bounded behavior-preserving code-refactor skill. Demo implementation remains with Demo Agent under `target=demo`.

**Caller boundary:** The caller must pass the explicit host `project` and `target`; this Skill neither chooses either value nor grants general cross-target access. Demo Agent uses `target=demo` for Demo work and has standing permission to use `target=main` for relevant read-only Main context at stage start. Main, Sub Agent, and Local Agent use `target=main`; Local's permissions remain limited to its one tested task type and do not include Demo access.
