# Backend ENV Refactor · Phase 4 Behavior and Test Map

This map identifies the tests that must protect behavior during the planned Domain boundary fixes and later module extraction. It does not claim complete coverage. Baseline test results are in `phase-0-baseline.md`; these tests must be rerun after an implementation task that affects them. No test should be removed just because implementation moved.

## Existing behavior anchors

| Behavior / invariant | Existing tests | What the tests prove | Gap before structural migration |
| --- | --- | --- | --- |
| Project document loading, parsing, view model | `Backend ENV/test/lib/_docs/compilationContext.test.mjs`, `designReading.test.mjs`, `parseDocParts.test.mjs`, `parseEnvTypes.test.mjs`, `structureMeta.test.mjs`, `testTree.test.mjs` | Specific parser/context outputs and document projections | The UI-facing `environment.parts.domains` is built from merged Environment and internal-design flow, so it cannot prove what was declared in the raw Environment file. BND-03 adds root-level internal `documentFacts` with raw Environment declarations and per-design pseudo Interface signatures; these facts must not change `environments` or App Bridge payload shape. |
| File and document rules | `Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs` | Many format/type/ownership/source-layout checks; tests also import helper exports through Workspace validation facade | Existing coverage is mixed: rule behavior and helper unit tests are bundled; identify assertions for the two cross-Domain helpers before moving them |
| Backend Domain graph | `Backend ENV/test/lib/architecture/domain-dependency-graph.test.mjs` | Static cycles and selected forbidden Workspace internal paths | Does not enforce public-interface allowlists or reject FileRules→ProjectDocuments, Gateway→DesignReview internals, Workspace→FileRules helper exports, or `PROJECTS_ROOT` |
| Compiler grammar, resolution, semantics, identity, sequence | `Backend ENV/test/lib/flow/{parse,callStructure,validatePlan,emit-await,sequenceOps,stageContainment,workspaceLifecycle}.test.mjs`, `test/lib/flow/internal/*.test.mjs` | Representative parser, IR, async/cross, topology, projection and sequence behaviors | Coverage is substantial but current internal tests depend on the file layout; extraction needs a per-function owner map and import updates, not bulk moves |
| Compiler old compatibility facade | `Backend ENV/test/lib/flow/*.test.mjs`, notably `parse`, `collapse`, `callStructure`, `emit-await`, `sequenceOps`, `stageContainment`, `workspaceLifecycle` | The `Flow` UMD surface is currently exercised across features | Does not establish whether an external consumer depends on the old output shape; do not delete before external compatibility review |
| App Bridge HTTP wire contract | `Backend ENV/test/contracts/appBridge.contract.test.mjs` plus HTTP/server tests | Schema validation and representative HTTP responses against OpenAPI | Existing App Bridge work is uncommitted and protected; refactor tests must not alter frozen schema/route/field/status/SSE behavior |
| HTTP server routing | `Backend ENV/test/gateway/server.test.mjs` | Standalone server startup and basic route behavior, including absent legacy route | Need explicit annotation GET/POST requests after relocating the handler from DesignReview into Gateway |
| MCP annotations | `Backend ENV/test/annotation/store.test.mjs`, `targetValidation.test.mjs`, `mcpClearAnnotations.test.mjs`, `mcpAnnotationSelections.test.mjs` | Atomic store behavior, semantic target validation, clear semantics, selection read model | Need end-to-end `annotate_workspace` request through Workspace-owned orchestration proving old set remains on project/target/store error; current package includes per-tool tests but verify full route assertion |
| UI consumes contract-shaped backend data | UI `test/lib/diagram/*`, App Bridge UI contract tests | UI projection/rendering against selected payloads | Several tests import Backend private source directly; migrate separately before claiming UI tests are independently runnable without Backend checkout |
| Backend/UI production boundary | `Backend ENV/test/gateway/environmentIsolation.test.mjs` | UI production `src`/`app` does not import Backend source | Test deliberately does not scan UI tests; keep this distinction visible |

## Required characterization before each migration

### Boundary migration batch A: project catalog

- Positive: same project names and `root` response as current `/api/projects` implementation.
- Negative: missing/inaccessible projects root retains current status/error payload.
- Architecture: Gateway may call documented Workspace catalog operation, but importing `catalogRoot.ts` / `PROJECTS_ROOT` is rejected.
- Existing App Bridge response assertions remain byte/field compatible according to the OpenAPI contract.

### Boundary migration batch B: FileRules and ProjectDocuments

- Positive: representative project with nested Environment/Domain docs returns the same `ok`, errors and warnings.
- Negative: missing required docs, unknown Type refs, malformed pseudo/Interface bodies, duplicate file ownership, invalid Domain layout each preserve current diagnostic category and association.
- Architecture: FileRules does not import ProjectDocuments implementation files; Workspace only imports declared FileRules Interfaces.
- Characterize whether FileRules relies on fields already present in `ProjectDocumentModel` before changing parser ownership.

### Boundary migration batch C: annotation flow

- Positive: MCP `annotate_workspace` compiles a project, validates all targets, atomically replaces the full set, and returns the same `setId`/count payload.
- Negative: project error, invalid target in any item, duplicate IDs, empty message, or store normalization failure leaves the previous set untouched and preserves JSON-RPC/MCP error shape.
- Clear: missing project error, absent set idempotency, existing set cleared only for the requested project; receipt unchanged.
- Read selection: absent set yields empty success; selected solution fields and ordering match current response.
- App Bridge: GET/POST Annotation routes retain current status, shape, cancellation-on-repeat, and stale set behavior.
- Architecture: Gateway calls Workspace for multi-Domain submission; Gateway HTTP adapters call only declared DesignReview public operations; no route imports DesignReview handler/store internals.

### Boundary migration batch D: Compiler extraction

- Per extracted function group, preserve parser acceptance/rejection, errors/warnings, FlowIR shape, call/step identity, StageMap topology, sequence row ordering and projection behavior.
- Keep direct tests of a Compiler internal only in Compiler-owned test files; tests in other Environments use public wire fixtures or documented package contracts.
- Do not treat a passing public endpoint as proof that all compiler intermediate invariants survived.

## Architecture gate test requirements

The current graph test is cycle-focused. The replacement/additional guard must include:

1. A positive fixture for each documented allowed edge and interface entry.
2. Negative fixture for deep import into another Domain's internal file even if the symbol is exported.
3. Negative fixture for importing a private symbol from a mixed public/internal barrel.
4. Domain-name ownership based on declared Domains, not hard-coded file-path guesses alone.
5. A separate explicit allowlist for `shared` public modules and their callable names.
6. A distinct mode for test files, so Compiler tests can exercise Compiler internals while cross-Environment tests cannot quietly become production architecture evidence.
7. Coverage of TS import/export, CJS require, aliases, re-exports, and statically resolvable dynamic calls; unresolved computed imports produce a report requiring explicit review.

## Exit criteria

- Every source group moved by the current phase has at least one positive and one relevant negative/edge behavior assertion.
- Every boundary migration has a route-level or public-interface test, not only tests for helper functions.
- Existing tests that assert old behavior are classified as product behavior, compatibility behavior, implementation-unit test, or obsolete expectation before removal.
- No behavior is declared preserved solely because a test count remains unchanged.
