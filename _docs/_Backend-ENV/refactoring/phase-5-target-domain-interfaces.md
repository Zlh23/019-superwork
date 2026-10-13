# Backend ENV Refactor · Phase 5 Target Domain Interfaces

Status: internal target proposal derived from current source and documented responsibilities. It preserves the existing six Domains and external protocols. Public operations below are Domain-to-Domain contracts, not additions to App Bridge or MCP wire schemas. Their final declaration belongs in the relevant Domain Environment/Interface design documents before Cursor implements each migration.

## Fixed rules

- A cross-Domain call must use a named operation in the target Domain's explicit public Interface list and its designated public facade. Importability, TypeScript `export`, CommonJS `module.exports`, a barrel, or a deep path alone grants no caller access.
- A Domain's implementation modules, state Store, parser internals, transport handlers, and unlisted helpers stay private to that Domain.
- Shared helpers are callable across Domains only when listed in `shared-contracts.md` with their allowed callers.
- Workspace owns workflows that combine multiple Domains. Gateway owns protocol parsing, error mapping, route registration, and MCP tool definitions. A single-Domain action may be routed from Gateway directly to that Domain's public Interface.
- No App Bridge or MCP route, request/response field, status, enum, error shape, state lifecycle, or SSE behavior changes in this plan.

## Target public interface set

### Workspace

| Operation | Contract and purpose | Consumer |
| --- | --- | --- |
| `listProjects() → ProjectCatalog` | Returns `{projects, root}` as documented; `PROJECTS_ROOT` remains internal | Gateway projects adapter |
| `loadProject(name) → CompiledProject` | Current project-read result/status contract | Gateway HTTP adapter; Workspace-owned annotation workflow |
| `projectFlow(input) → FlowProjectionResult` | Validates a flow projection request and returns current result/status | Gateway project adapter |
| `validateProject(name) → ValidationOutcome` | Complete document and flow validation | Gateway MCP adapter |
| `annotateWorkspace(input) → AnnotationSubmissionResult` | Loads and validates the project, then delegates one complete annotation set to DesignReview; multi-Domain orchestration. Returns domain data such as `setId` and `count`, never MCP/JSON-RPC framing | Gateway MCP adapter |

`projectRequest()` is the current implementation symbol for documented `projectFlow()`. The public facade should expose the documented operation name and the route should call it. Keep the current response/error mapping and support the StageMap and Control Flow branches unchanged.

### ProjectDocuments

| Operation | Contract and purpose | Consumer |
| --- | --- | --- |
| `readProject(docsDir) → ProjectDocumentModel` | Reads/assembles project source and parsed document model. Its root-level internal `documentFacts` has `environmentDeclarations: [{environment, file, domains: [{name, fields, interfaces: [{name, sig, steps}]}]}]` parsed from each raw Environment file, plus `designPseudoInterfaces: [{environment, domain, documentId, signatures}]` parsed from each internal-design pseudo block. Workspace passes these facts to FileRules but must not put them in `environment.parts`, `ProjectSnapshot.environments`, or App Bridge responses. | Workspace |

Private parser helpers such as `projectDesignReading`, `extractPseudoBody`, `extractDomainDocs`, and `loadProjectSource` are not cross-Domain entry points.

### FileRules

| Operation | Contract and purpose | Consumer |
| --- | --- | --- |
| `prepareSourceOwnership(projectDir, environments, options) → SourceOwnershipIndex` | Builds the rule-owned source ownership index needed to prepare the Workspace model | Workspace |
| `validateDocumentRules(docsDir, compiledContext) → FileRuleReport` | Executes mechanical file/document rules against the parsed model and request-local file snapshot | Workspace |
| `validateStageInterfaceCoverage(environments, blocks) → warnings` | Applies FileRules' Stage/Interface coverage rule to Compiler-produced plain data | Workspace |

These three are intentional public rule operations because Workspace already consumes them in the production use case and their semantics belong to FileRules. The public FileRules facade must export only these named operations. Helpers such as `collectTypeNames`, `skillExists`, `reachableRuntimeSources`, `sourceEnvironmentName`, and low-level ownership primitives remain private. A later implementation may fold Stage coverage into `validateDocumentRules()` if that reduces the public surface without making FileRules call Compiler; do not expose extra helpers to preserve current convenience.

FileRules will stop importing ProjectDocuments parser implementation files. It consumes `documentFacts` plus parsed document models supplied by Workspace. The UI-facing `environment.parts.domains` model is assembled with internal-design Interface steps, so it cannot replace the raw Environment declaration facts used by FileRules. Workspace keeps the root-level facts out of its UI response projection. This internal data change does not alter App Bridge DTO fields.

### Compiler

| Operation | Contract and purpose | Consumer |
| --- | --- | --- |
| `compileFlow(source) → CompiledFlow` | Compiles the one controlled-flow source | Workspace |
| `validateFlowProjection(ir) → projection result` | Validates control-spine projection | Workspace |
| `projectInterfaceReadModel(ir, domain, interface, steps)` | Projects compiled call/read data | Workspace |
| `project(ir, viewState) → FlowViewModel` | Generates logical Control Flow view | Workspace, DesignReview target validation |

These calls must use the documented Compiler facade modules. `flow/internal/` remains Compiler-private. The old UMD `flow.cjs` compatibility facade stays unresolved until COMP-01 consumer analysis is complete.

### DesignReview

| Operation | Contract and purpose | Consumer |
| --- | --- | --- |
| `readAnnotations(project) → AnnotationSet \| null` | Reads the current set; Gateway maps it to the App Bridge view | Gateway HTTP adapter |
| `selectAnnotation(input) → AnnotationSet` | Selects/toggles a solution with stale-set checks | Gateway HTTP adapter |
| `submitAnnotationSet(snapshot, request) → AnnotationSet` | Validates every semantic target against one current project snapshot and atomically replaces the complete set | Workspace only |
| `clearAnnotations(project) → AnnotationSet \| null` | Clears one project's set and returns the prior set for MCP receipt mapping | Gateway MCP adapter |
| `readAnnotationSelections(project) → AnnotationSelectionView` | Returns the documented selection projection | Gateway MCP adapter |

`store.ts`, raw `getAnnotationSet()`, normalization primitives, and target-validation helpers remain private. The public submit operation owns the existing all-or-nothing behavior. If it calls Compiler to project a target Stage, it may call the documented `project()` Interface only. It must not depend on Gateway or Workspace internals.

### Gateway

Gateway owns all HTTP handlers, MCP tools, route registry, JSON-RPC framing, and translation from Domain errors to current external responses. `annotationRoute.ts` moves into Gateway. MCP `annotate_workspace` calls Workspace's `annotateWorkspace()` then maps `AnnotationSubmissionResult` to the existing receipt; MCP clear/read-selection and App Bridge read/select invoke only the corresponding public DesignReview operations. Project handlers call only public Workspace operations.

## Allowed production dependency graph

```text
Gateway ──public Workspace operations──▶ Workspace
Gateway ──single-Domain read/select/clear operations──▶ DesignReview
Workspace ──public parsed-model operation──▶ ProjectDocuments
Workspace ──public file-rule operations──▶ FileRules
Workspace ──public compile/projection operations──▶ Compiler
Workspace ──public annotation submit operation──▶ DesignReview
DesignReview ──public project projection──▶ Compiler
Compiler / ProjectDocuments / FileRules / Workspace ──listed shared operations──▶ shared
```

Any additional edge needs a specific public operation and documented reason; no implementation path is allowed to become an edge by accident.

## Cursor migration order

Implementation is subdivided by Domain internal design units in [`cursor-atomic-execution-plan.md`](./cursor-atomic-execution-plan.md). Current accepted work: **BND-01** project catalog boundary, **BND-02** FileRules facade boundary, and **BND-03-PD** ProjectDocuments model-first decoupling. Remaining units are BND-03-FR FileRules documentation rules; BND-04 DesignReview annotation session, Workspace project workflows (including BND-06), and Gateway protocol adapters; BND-07 architecture gate; then evidence-approved deprecation and internal-module work.

Do not dispatch an entire roadmap phase or multiple independent Domain designs as one task. Within one design unit, include all related source, Type, test, and direct-call-site changes needed to finish that responsibility; file count is not a split criterion. Main-Agent-only preparation and unresolved product/compatibility decisions remain outside Cursor implementation tasks.

## Decision and escalation boundary

User decisions already recorded: strict public-interface-only cross-Domain calls; Workspace owns multi-Domain annotation submission; external protocols remain unchanged. Internal function placement, facade file choice, and equivalent test movement are main-Agent decisions. Escalate only if source evidence shows the plan would change an external behavior, alter the meaning of a public Domain contract beyond the operation list above, or require a different Domain to own existing product state.
