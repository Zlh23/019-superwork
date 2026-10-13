# Project Progress

Current stage: Backend ENV Refactor Roadmap — baseline and inventory are recorded; Phase 2 boundary repairs are in progress; Phase 3–5 candidate, behavior-test, and interface maps are drafted; implementation tasks have been refined into smaller cards in `cursor-atomic-execution-plan.md`, and no new card was dispatched during plan refinement.

Confirmed decisions:

- The user wants the Backend ENV refactoring roadmap executed step by step with Cursor Agent collaboration.
- Current user authorization permits Cursor collaboration for bounded tasks. DSH/DSS is prohibited by the user's global instruction.
- App Bridge Alpha 1.0.001 routes, fields, requiredness, nullability, enums, status codes, and SSE semantics are frozen unless the user explicitly approves a new version decision.
- Do not reset, stash, overwrite, clean, commit, or push the existing uncommitted App Bridge work.
- Cursor Agent is an executor for atomic, fully specified tasks. Main Agent owns repository research, architecture, task decomposition, acceptance, integration, and user escalation.
- Cross-Domain calls may use only the target Domain's explicitly documented public Interface and entry point. Undocumented helpers, stores, handlers, deep implementation paths, barrel exports, or language-level exports remain private to their owning Domain. This is a confirmed user rule, not an open preference.
- The user confirmed Workspace owns the multi-Domain annotation submission use case (compile project + submit to DesignReview). Gateway remains the MCP transport adapter and delegates to Workspace; external MCP/App Bridge wire behavior stays fixed.

Unsupported prerequisite or OPEN problem:

- No product capability has yet been proven obsolete or safe to remove.
- The static cross-Domain graph has been collected; remaining boundaries will be verified as each atomic card is implemented and reviewed.
- Confirmed boundary violations are recorded in `_docs/_Backend-ENV/refactoring/phase-1-capability-inventory.md` under ARCH-01. BND-01 is repaired and independently verified: Gateway no longer reads Workspace's `PROJECTS_ROOT`. BND-02 is now repaired and independently verified: Workspace calls only `FileRules/public.cjs` and no longer re-exports FileRules helpers. Remaining confirmed items are FileRules → ProjectDocuments private parsers and Gateway → DesignReview Store/target-validation/route implementation.
- Current docs conflict on annotation orchestration: Workspace says it is the cross-Domain use-case orchestrator, while Gateway docs describe calling DesignReview's internal write operations. User selected Workspace; the atomic plan separates the DesignReview and Workspace contract updates before code changes.
- Phase 3 has identified exact-mirror Backend ProjectDocuments TS files with no Backend runtime/test imports, a Compiler compatibility-vs-service entry pair that is not yet proven equivalent, a `legacy` StageMap identity fallback not proven to correspond to retired Export cross syntax, and UI tests coupled to Backend source. No product feature has been approved for removal.
- Existing App Bridge changes make the worktree dirty; future edits must preserve and distinguish them.

Next action:

- Follow `_docs/_Backend-ENV/refactoring/cursor-atomic-execution-plan.md`, not the parent phases as Cursor prompts. BND-01/02 are complete. The next bounded card is BND-03-DOC-PD, followed by a ProjectDocuments-only `documentFacts` model/test card and a FileRules-only consumer/test card. The `documentFacts` shape and raw-versus-merged distinction are recorded in the atomic plan and Phase 5. Then proceed through BND-04 one Domain slice at a time; Workspace orchestration is already confirmed. No next Cursor card has been dispatched in this plan-refinement turn.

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
