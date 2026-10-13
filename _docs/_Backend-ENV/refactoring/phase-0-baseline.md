# Backend ENV Refactor · Phase 0 Baseline

原始盘点日期：2026-10-13（Asia/Shanghai）；最新代码复核：2026-10-14（Asia/Shanghai）。以下原始 Git/验证快照保留作历史记录；最新代码验证记录见“Verified source checkpoint”节。

## Verified source checkpoint (2026-10-14)

| Item | Current evidence |
| --- | --- |
| Repository / branch | `/home/zlh/projects/010-my-ai-workspace` / `alpha-1.0.001-app-bridge` |
| HEAD | `46d6c62f1771a5acaa75d8753b5e9351209e3148` |
| Remote branch | `origin/alpha-1.0.001-app-bridge` points to the same HEAD; `origin/main` is `164cca13b2b297d9dc993924a53b8028511a0b53`; `origin/refactor/backend-domain-legacy-cleanup` is `fca7bd5f470ff5c2f541dcdfc356469686602c99` |
| Worktree | Clean; `git diff --check` passed |
| App Bridge | Alpha 1.0.001 implementation and verification are committed and pushed in `fb61b79` and `b8ffc9b`; routes, fields, requiredness, nullability, enums, status codes, and SSE behavior remain frozen. |
| Backend tests / typecheck | After BND-03-PD: `npm test`: 166 passed, 0 failed; `npm run typecheck`: passed |
| UI tests / typecheck / build | `npm test`: 132 passed, 0 failed; `npm run typecheck`: passed; `npm run build`: passed with Next.js 16.3.5 and all five API routes generated |

Current reproducible `Backend ENV/src` inventory (source files only; excludes tests, docs, dependencies, and generated output):

| Directory | Files | Lines |
| --- | ---: | ---: |
| Compiler | 29 | 7,445 |
| ProjectDocuments | 12 | 2,204 |
| FileRules | 3 | 695 |
| Gateway | 10 | 489 |
| Workspace | 8 | 277 |
| DesignReview | 3 | 246 |
| shared | 2 | 35 |
| **Total** | **67** | **11,391** |

The BND-03-DOC-PD contract is already present in the pushed docs (first included in `fb61b79`). BND-03-PD is accepted and pushed in `46d6c62`; its focused fixture, full Backend tests, typecheck, `readProject()` path, and Workspace response mapping were checked. The next work is the complete BND-03-FR `FileRules/documentation-contract` design unit described in `cursor-atomic-execution-plan.md`; the current uncommitted change to that document must be preserved and reviewed with its implementation and tests. The old uncommitted-App-Bridge warning below is historical; continue to preserve the frozen protocol and inspect Git state before every unit.

## Git 与工作区

- Repository: `/home/zlh/projects/010-my-ai-workspace`
- Branch: `alpha-1.0.001-app-bridge`
- HEAD: `164cca13b2b297d9dc993924a53b8028511a0b53`
- Remote refs observed: `origin/main` points to the same HEAD; `origin/refactor/backend-domain-legacy-cleanup` points to `fca7bd5f470ff5c2f541dcdfc356469686602c99`; no remote `alpha-1.0.001-app-bridge` branch was listed.
- The worktree is intentionally not clean. It contains pre-existing, uncommitted Alpha 1.0.001 App Bridge changes and this roadmap/baseline. No reset, stash, cleanup, commit, or push was performed.
- Before future edits, compare against the current diff and retain all App Bridge work. `git diff --stat` does not include untracked files, so inspect both `git status --short` and untracked contents.

### Protected existing App Bridge changes

Modified: `Backend ENV/package-lock.json`, `Backend ENV/package.json`, `Backend ENV/src/Compiler/flow/types.ts`, `Backend ENV/src/DesignReview/annotationRoute.ts`, `Backend ENV/src/Workspace/projectRequest.ts`, `UI ENV/package-lock.json`, `UI ENV/package.json`, `UI ENV/src/Context/useContextController.ts`, `UI ENV/src/Diagram/requestControlFlow.ts`, `UI ENV/src/Diagram/stageMapModel.ts`, `UI ENV/src/Review/components/AnnotationWorkspace.tsx`, `UI ENV/src/shared/bridge/Compiler/flow/types.ts`, `_docs/_Backend-ENV/Gateway/app-bridge.md`, `_docs/_Backend-ENV/types.md`, `_docs/_UI-ENV/Context/project-context.md`, `_docs/_UI-ENV/types.md`, `_docs/bridge/_App-Bridge.md`.

Untracked from the existing App Bridge work: `Backend ENV/test/contracts/`, `UI ENV/src/shared/bridge/appBridge.ts`, `UI ENV/test/contracts/`, `_docs/bridge/app-bridge.openapi.yaml`.

This refactor roadmap is separate planning material; it does not change the App Bridge protocol. Keep the existing modifications intact and rerun their contract tests after relevant Backend work.

## Reproducible source inventory

Scope: files under `Backend ENV/src`; tests, docs, dependencies and generated output excluded.

| Directory | Files | Lines |
| --- | ---: | ---: |
| Compiler | 29 | 7,445 |
| ProjectDocuments | 12 | 2,158 |
| FileRules | 2 | 664 |
| Gateway | 10 | 489 |
| Workspace | 8 | 270 |
| DesignReview | 3 | 246 |
| shared | 2 | 35 |
| **Total** | **66** | **11,307** |

Largest files observed:

| File | Lines |
| --- | ---: |
| `Compiler/flow/internal/emitRuntime.cjs` | 1,395 |
| `Compiler/flow/internal/shared.cjs` | 1,118 |
| `Compiler/flow/internal/parse.cjs` | 1,091 |
| `ProjectDocuments/loadWorkspaceDocs.cjs` | 551 |
| `Compiler/flow/internal/sequenceModel.cjs` | 579 |
| `Compiler/flow/internal/validatePlan.cjs` | 449 |

The `sequenceModel.cjs` and `validatePlan.cjs` rows are ordered by responsibility grouping, not size; their exact line counts are shown. These counts describe concentration only and do not prove a boundary defect.

## Commands and current results

All commands below ran against the current dirty worktree on 2026-10-13.

| Working directory | Command | Result |
| --- | --- | --- |
| repository root | `git status --short --branch`, `git rev-parse HEAD`, `git diff --stat`, `git diff --check` | Branch/HEAD recorded above; worktree dirty as listed; `git diff --check` passed. |
| `Backend ENV` | `npm test` | Passed: 165 tests, 0 failed, 0 skipped. Includes live App Bridge contract and standalone Backend HTTP process coverage. |
| `Backend ENV` | `npm run typecheck` | Passed: `tsc --noEmit`. |
| `UI ENV` | `npm test` | Passed: 132 tests, 0 failed, 0 skipped. |
| `UI ENV` | `npm run typecheck` | Passed: `tsc --noEmit`. |
| `UI ENV` | `npm run build` | Passed: Next.js 16.3.5 production build; routes include `/api/annotations`, `/api/mcp`, `/api/project`, `/api/project/updates`, `/api/projects`. |
| repository root | `git ls-remote --heads origin` | Listed `main` and `refactor/backend-domain-legacy-cleanup`; no remote App Bridge branch. |

No package version, product version, protocol, or source implementation was changed while collecting this baseline. The commands prove only the checks listed; they do not prove the domain map is correct, deprecated functionality is unused, or that the backend has no hidden coupling.

## Original next work (historical)

Proceed to roadmap Phase 1: produce a capability-to-entrypoint-to-implementation-to-test-to-consumer traceability inventory. Do not delete or merge features based only on this baseline.
