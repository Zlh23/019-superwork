# Project Progress

Current stage: Backend ENV Refactor Roadmap — Phase 2 boundary repairs are in progress. BND-01, BND-02, and BND-03-PD are accepted. Next is the single documentation card BND-03-DOC-FR. Phase 3–5 remain audit/design inputs, not completion claims.

Latest verified source checkpoint (2026-10-14): commit `46d6c62f1771a5acaa75d8753b5e9351209e3148` on `alpha-1.0.001-app-bridge`, matching `origin/alpha-1.0.001-app-bridge`; worktree was clean at that checkpoint. App Bridge Alpha 1.0.001 work is committed and pushed. Backend after BND-03-PD: 166/166 tests passed and typecheck passed. UI baseline: 132/132 tests, typecheck, and production build passed. Source inventory is in `refactoring/phase-0-baseline.md`.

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
- Confirmed boundary violations are recorded in `_docs/_Backend-ENV/refactoring/phase-1-capability-inventory.md` under ARCH-01. BND-01 is repaired and independently verified: Gateway no longer reads Workspace's `PROJECTS_ROOT`. BND-02 is repaired and independently verified: Workspace calls only `FileRules/public.cjs` and no longer re-exports FileRules helpers. BND-03-PD is accepted: ProjectDocuments now supplies raw document facts at the model root; FileRules still has its private parser imports pending BND-03-FR. Gateway → DesignReview Store/target-validation/route implementation remains open.
- Current docs conflict on annotation orchestration: Workspace says it is the cross-Domain use-case orchestrator, while Gateway docs describe calling DesignReview's internal write operations. User selected Workspace; the atomic plan separates the DesignReview and Workspace contract updates before code changes.
- Phase 3 has identified exact-mirror Backend ProjectDocuments TS files with no Backend runtime/test imports, a Compiler compatibility-vs-service entry pair that is not yet proven equivalent, a `legacy` StageMap identity fallback not proven to correspond to retired Export cross syntax, and UI tests coupled to Backend source. No product feature has been approved for removal.
- No product capability is approved for removal. BND-03 and BND-04 remain open; BND-06/07 and later extraction cards have not been accepted.

Next action:

- BND-03-DOC-PD is satisfied by `_docs/_Backend-ENV/ProjectDocuments/document-projection.md` and `_docs/_Backend-ENV/types.md` (introduced in `fb61b79`); BND-03-PD is accepted and pushed in `46d6c62`. Its regression fixture and full Backend checks passed.
- Follow `_docs/_Backend-ENV/refactoring/cursor-atomic-execution-plan.md`, not parent phases as Cursor prompts. Next prepare and dispatch only BND-03-DOC-FR; after review, BND-03-FR can consume the accepted model. Workspace annotation orchestration is already confirmed.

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
