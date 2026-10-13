# Project Progress

Current stage: Backend ENV Refactor Roadmap — Phase 2 boundary repairs are in progress. BND-01 and BND-02 are accepted. The BND-03-DOC-PD contract is already present in the pushed documentation; the next implementation card is BND-03-PD. Phase 3–5 remain audit/design inputs, not completion claims.

Current checkpoint (2026-10-14): branch `alpha-1.0.001-app-bridge`, HEAD and `origin/alpha-1.0.001-app-bridge` both `a0601d21d63c5f70f9d220a1ced8927f22fb12a1`; worktree clean. App Bridge Alpha 1.0.001 work is committed and pushed. Latest baseline before this documentation-only checkpoint: Backend 165/165 tests and typecheck passed; UI 132/132 tests, typecheck, and production build passed. Source inventory is in `refactoring/phase-0-baseline.md`.

Confirmed decisions:

- The user wants the Backend ENV refactoring roadmap executed step by step with Cursor Agent collaboration.
- Current user authorization permits Cursor collaboration for bounded tasks. DSH/DSS is prohibited by the user's global instruction.
- App Bridge Alpha 1.0.001 routes, fields, requiredness, nullability, enums, status codes, and SSE semantics are frozen unless the user explicitly approves a new version decision.
- Inspect and preserve the current worktree before every card. The App Bridge changes described in the original baseline are now committed and pushed; its external contract remains frozen. The user authorized the main agent to commit/push each verified refactor slice; Cursor must not commit or push.
- Cursor Agent is an executor for atomic, fully specified tasks. Main Agent owns repository research, architecture, task decomposition, acceptance, integration, and user escalation.
- Cross-Domain calls may use only the target Domain's explicitly documented public Interface and entry point. Undocumented helpers, stores, handlers, deep implementation paths, barrel exports, or language-level exports remain private to their owning Domain. This is a confirmed user rule, not an open preference.
- The user confirmed Workspace owns the multi-Domain annotation submission use case (compile project + submit to DesignReview). Gateway remains the MCP transport adapter and delegates to Workspace; external MCP/App Bridge wire behavior stays fixed.

Unsupported prerequisite or OPEN problem:

- No product capability has yet been proven obsolete or safe to remove.
- The static cross-Domain graph has been collected; remaining boundaries will be verified as each atomic card is implemented and reviewed.
- Confirmed boundary violations are recorded in `_docs/_Backend-ENV/refactoring/phase-1-capability-inventory.md` under ARCH-01. BND-01 is repaired and independently verified: Gateway no longer reads Workspace's `PROJECTS_ROOT`. BND-02 is now repaired and independently verified: Workspace calls only `FileRules/public.cjs` and no longer re-exports FileRules helpers. Remaining confirmed items are FileRules → ProjectDocuments private parsers and Gateway → DesignReview Store/target-validation/route implementation.
- Current docs conflict on annotation orchestration: Workspace says it is the cross-Domain use-case orchestrator, while Gateway docs describe calling DesignReview's internal write operations. User selected Workspace; the atomic plan separates the DesignReview and Workspace contract updates before code changes.
- Phase 3 has identified exact-mirror Backend ProjectDocuments TS files with no Backend runtime/test imports, a Compiler compatibility-vs-service entry pair that is not yet proven equivalent, a `legacy` StageMap identity fallback not proven to correspond to retired Export cross syntax, and UI tests coupled to Backend source. No product feature has been approved for removal.
- No product capability is approved for removal. BND-03/04 remain open; BND-06/07 and later extraction cards have not been accepted.

Next action:

- BND-03-DOC-PD is already satisfied by `_docs/_Backend-ENV/ProjectDocuments/document-projection.md` and `_docs/_Backend-ENV/types.md` (introduced in `fb61b79`, present at current HEAD); the main agent checked the fields, exclusions, `readProject()` spread path, and `compileProject.ts` response mapping. Do not repeat that card.
- Follow `_docs/_Backend-ENV/refactoring/cursor-atomic-execution-plan.md`, not parent phases as Cursor prompts. The main agent has fixed BND-03-PD's parser procedure and empty-input behavior in that plan. Dispatch only BND-03-PD, then independently review and verify before considering the next card. Workspace annotation orchestration is already confirmed.

Evidence:

- `_docs/_Backend-ENV/Backend-Refactoring-Roadmap.md`
- `_docs/_Backend-ENV/refactoring/phase-0-baseline.md`
- `_docs/_Backend-ENV/refactoring/phase-1-capability-inventory.md`
- `_docs/_Backend-ENV/refactoring/phase-2-domain-boundary-audit.md`
- `_docs/_Backend-ENV/refactoring/phase-3-deprecation-and-duplication-audit.md`
- `_docs/_Backend-ENV/refactoring/phase-4-behavior-test-map.md`
- `_docs/_Backend-ENV/refactoring/phase-5-target-domain-interfaces.md`
- `_docs/_Backend-ENV/refactoring/cursor-atomic-execution-plan.md`
- Cursor case `2cf0ab51-9168-440e-89fa-388e8a581b82`: BND-01 listProjects/ProjectCatalog implementation accepted; Backend typecheck and 165 tests independently passed.
- Backend tests: 165 passed; Backend typecheck passed.
- Latest UI verification after fixing repeated-call drawing identity: 132 tests passed; `npm run build` passed and completed TypeScript validation.
- Latest Backend verification: 165 tests passed; `npm run typecheck` passed.
- `Alpha 1.0.001` remains unchanged because this fix changes internal drawing identity only; no App Bridge wire contract changed.
- Roadmap 起始基线：HEAD `164cca13b2b297d9dc993924a53b8028511a0b53`，branch `alpha-1.0.001-app-bridge`；当时工作区状态见 baseline report。
- 最新发布：commit `fb61b79c939df566c946ba0630d22e496061b306` 已推送到 `origin/alpha-1.0.001-app-bridge`。GitHub Actions 当前未返回该分支的运行记录。
