---
name: alpha-workspace-change
description: Default Alpha Workspace maintenance Skill. Feature-first: confirm or update the Feature contract before code, impact-check all data categories, then synchronize only actually affected MCP records and read them back with warnings.
---

# Alpha Workspace Change

Default maintenance Skill for any selected Alpha Workspace project. Every managed project must have at least one callable maintenance Skill; this shared Skill is that default entry. Preserve Feature-first. After implementation, synchronize every actually affected saved record through Alpha Workspace MCP—never by editing `.Alpha_Workspace/project.json`.

## Feature and Interface inheritance

An Interface is a specialized Feature in the fixed `Interface` Feature Group. Unless a request or rule explicitly says it applies only to ordinary Features, every rule stated for a Feature also applies to Interface Features. This includes Feature-first planning, `isFuture` handling, review and test coverage, change status, source ownership, line counts, reading/display behavior, and post-change synchronization. Interface-specific requirements—such as its unique human-readable `title`, callable signature in `summary`, input/output contract, and implementation location—add constraints; they do not remove inherited Feature requirements. For every Feature-level behavior or presentation change, explicitly check both an ordinary Feature and an Interface scenario before considering the change complete.

## Interface

**Name:** `alpha-workspace-change`

**Input:** Explicit `project` and `target`, user intent or observed defect, relevant Feature/context records, and scope limits.

**Output:** Confirmed Feature contract or Feature delta with MCP readback; an impact checklist (review vs rewrite); implementation handoff; post-change readback of every actually updated record plus acceptance-held records; and `state.warnings`.

## 快捷入口：清警

用户说“清警”时，将其视为对当前项目进行完整警告清理：分别读取 Main 与 Demo 的最新状态，按职责修复所有真实警告并读回。Main Agent 负责 Main；Demo 内容只交给 Demo Agent 通过 Cursor 处理。只有 Main 与 Demo 的警告都为零，才能报告完成；无法修复的项目必须逐项说明原因，并明确任务尚未完成。

## Impact categories (review every change; rewrite only when content is stale)

For each request, list which categories *might* be affected, then update **only** records whose content is made inaccurate by actual changed behavior, configuration, or contracts. Reviewing for impact is mandatory; rewriting untouched accurate records is forbidden.

| Category | MCP surface | When to update |
| --- | --- | --- |
| Project display metadata | `environment` `configure` (`projectName`, `summaryMarkdown`, `versionLabel`; `projectName`/`versionLabel` only on `target=main`) | Display name, project/demo summary, or toolbar version label no longer matches reality |
| Environment overview | `environment` `read`/`update` — `overview.description`, `dependencies`, `communication`, `startup` | Runtime purpose, deps, external/internal links, or startup commands changed |
| Domain responsibilities | `domain` `read`/`update` — `introMarkdown` | Domain duty wording no longer matches what the Domain does |
| Aspect / Feature Group / Feature | `aspect` `read`/`update` (Feature Groups and Features) | Observable behavior, grouping, or Aspect composition changed; Feature-first gate for behavior |
| Domain Interface + implementing Aspect | `aspect` Interface Feature Group (same-name Interface Feature) and the Aspect that implements it | Public contract, signature text, or implementing Aspect binding changed |
| Skill ↔ same-name Interface | Skill file on disk + MCP Interface Feature whose `summary` matches the Skill `name` | Any edit to a `SKILL.md` (or equivalent) that is the Interface implementation |
| Source ownership | `source_ownership` `read`/`update` — full claims, hashes, line ranges | File lines or ownership mapping changed; Aspect is aggregate only, never a direct owner |
| Test ownership | `test_ownership` `list`/`read`/`create`/`update` — Feature identity, test names, declaration lines and hashes | A Feature behavior, test case, test file, or test ownership changes; every current Feature and discovered test case needs a direct Feature link; future Features are exempt |
| Warnings | `state` / response `state.warnings` | Always inspect after writes; fix or explicitly report document warnings |
| Version history | `version_history` | **Only** when the user explicitly authorizes a project version advance—never from ordinary code/Git changes |

When a version advance is authorized, use the product format `Alpha <major>.<minor>.<three-digit sequence>` and matching lowercase tag `alpha-<major>.<minor>.<three-digit sequence>` (optional descriptive suffix). Only the user can choose or change the `Alpha` prefix, major, and minor. The Agent may choose only an unused three-digit sequence within the confirmed line. For a new project, ask for `Alpha <major>.<minor>` before setting the initial version, then use `.000`. Never derive these parts from package SemVer. Keep old history and tags unchanged.

## Workflow

1. **Scope and maintenance gate.** Require explicit `project` and `target` on every MCP call. Use `alpha-workspace-context` (or equivalent) unless the caller already passed fresh, target-scoped MCP context and Feature readback for this task. Do not inspect or modify Demo docs/source unless `target=demo` and the Demo Agent owns the work.
   - Before a broad inventory or cross-Domain change, use `alpha-workspace-flow`'s long-context rule to decide whether independent work units need delegation. Confirm delegation is authorized, preserve one Feature-first contract and one owner per shared file/record, and send only the relevant context to each unit.
   - **Callable-maintainer check.** In the selected operating context, verify a callable maintenance Skill exists for the target project: both (a) an on-disk Skill file the operating Agent can invoke and (b) a matching MCP Interface Feature (`summary` = Skill `name`) with complete `source_ownership` for that file. Backend Skill-pair warnings appear only when an Agent Environment already exists—do not treat “no Agent Environment / no warnings” as proof that a maintainer is present.
   - **Missing contract/file pair — bootstrap (do not claim the project has a maintainer until the full pair is validated).** Prefer the shared default Interface `alpha-workspace-change`. Use the operating Agent’s already-available generic maintenance Skill plus Alpha Workspace MCP and the **target project’s** documented source-implementation workflow; do not manually copy Skill files across unrelated repos or invent paths.
     1. Confirm the target has a documented Agent source layout (or an explicitly approved convention for where Agent Skills live). If neither exists, **stop** and report that exact missing decision; do not assume a path.
     2. Route to `alpha-workspace-design` to create and read back only the missing MCP structure for the maintainer: Agent `environment` (as needed), Domain, Aspect, and the maintenance Interface Feature (same-name as the Skill), with `implementation.path`/`line` aimed at the approved layout. Read back those records and inspect `state.warnings`.
     3. Route to Sub Agent's implementation Skill (`alpha-workspace-implementation` for `target=main`, or the Demo Agent’s implementation Skill for `target=demo`) to create the corresponding `SKILL.md` under that documented Agent source layout—not under an invented or foreign-repo path.
     4. Through MCP, register **complete** `source_ownership` for the new Skill file (full line coverage, Interface owner), then read back ownership (`hashMatches=true`) and the Interface Feature, and confirm `state.warnings` has no Skill-pair / ownership gaps for that path.
     5. Only after that validated pair exists, resume ordinary Feature-first work for the original request.

2. **Feature-first contract gate.** Search for the relevant Feature if its path is unknown (`search` or `aspect` `search`), then `aspect` `read` it before inspecting implementation code. Do this for all implementation requests, including one-line debug fixes, small bugs, and visual/CSS tweaks.
   - If observable behavior or presentation must change: update the Feature through MCP and read it back **before** code.
   - If runtime still violates a Feature that accurately describes the intended result: keep that Feature as the acceptance contract; fix implementation only.
   - If the Feature is missing, inaccurate, or intent is unclear: stop at the contract gate; resolve intent and update/read back the Feature before code.
   - Pure internal refactor: identify the still-accurate Feature and record that visible behavior is unchanged; still run the impact checklist (Domain/Aspect wording may need updates even when Features stay).
   - Treat `isFuture=true` as a placeholder. If the user asks to start it, first MCP-update to `isFuture=false`, read back, then implement.
   - When working on versioned contracts or old tags, read `version_history` for manual legacy handling only; do not auto-migrate historical records.

3. **Pre-change impact checklist.** Before coding, record which of the impact categories above *might* be touched (Project → Environment → Domain → Aspect / Feature Group / Feature → Interface → Skill → source ownership → version history). Prefer reading current records for categories that look relevant. Distinguish *review* (must consider) from *rewrite* (only if content is wrong after the change).

4. **Route implementation** only after the contract gate. For `target=main`, Sub Agent owns the substantive requirements/design/documentation/implementation/refactor/review/testing workload. Main is the router, gathers user-only product or contract decisions, integrates cross-Domain results, and retains final acceptance. Local Agent may take only a small, fixed behavior-preserving code refactor that meets its tested O3 eligibility; other work does not flow to Local. For `target=demo`, the Demo Agent owns Demo Feature updates through MCP and only modifies Demo source. Its project-level standing permission allows it to proactively read relevant Main baseline contracts at intake, prototype, and iteration start using `target=main`, without per-task approval. Never write Main records or source from Demo work; escalate Main contract or shared integration changes to Main Agent.

5. **Post-change synchronize (actual impact only).** After code/config/Skill edits, walk the impact checklist against *what actually changed*. Through MCP, update every stale record in the categories above; skip categories whose saved content remains accurate. Required alignments when applicable:
   - Project display metadata via `environment` `configure`.
   - Environment `description` / `dependencies` / `communication` / `startup` via `environment` `update`.
   - Domain `introMarkdown` via `domain` `update`.
   - Aspect Feature Groups/Features via `aspect` `update`.
   - Domain Interface Features and their implementing Aspects via `aspect` (Interface Feature Group).
   - Skill file content and its same-name Interface Feature (`summary` = Skill `name`); keep `implementation.path`/`line` correct.
   - Source ownership: each affected file's complete claim set must cover every line exactly once via Feature or Interface owners; confirm hash only after the new line mapping is reviewed (`source_ownership` `update`).
   - Test ownership: enumerate discovered tests with `test_ownership` `list`; each test case must be linked exactly once to a current Feature using `{kind:"feature",aspect,groupTitle,featureSummary}`. Interface uses the fixed `Interface` group and its full signature as `featureSummary`. Preserve complete test file claims, test names, declaration line ranges, and the backend-computed SHA-256 via `test_ownership` create/update; read back and confirm the hash. Current Features need at least one test; `isFuture=true` Features are exempt. Test ownership is separate from source ownership; test files do not become production source.
   - Version history: only if the user explicitly authorized a project version advance.

6. **Readback and warnings.** Read back every record that was updated and every unchanged record still used for acceptance or attribution. Inspect `state.warnings`. Document warnings must be fixed or explicitly reported as unresolved blockers. Zero structural warnings do not replace checking whether content is outdated. Report any held (intentionally unchanged) contract explicitly.

7. **Per-reply state gate (mandatory before every user-facing reply).** Shared by Main, Sub Agent, and Local Agent when they operate through this Skill.
   - Immediately before sending **any** user-facing reply in an active task—progress, answers, handoffs, blockers, or completion/delivery—call Alpha Workspace MCP `state` (or an equivalent successful tool response that returns live `state`) for the **exact** `project` and `target` of this task. Do not reuse an earlier turn’s `state`, cached memory, or model impression. After any MCP write, refresh again before the next user-facing reply.
   - Intermediate replies treat the fresh `state.warnings` / errors as an **internal** gate only: use them to decide what to fix, escalate, or withhold. Do **not** mechanically announce “no warnings,” warning counts, or clearance unless the user asked for status or the reply is the completion/delivery report.
   - **Completion / delivery claims** still require one more fresh `state` read immediately before that final reply. Any remaining warning or error means the task is **not** complete—continue fixing through MCP, or stop with an incomplete/blocked report that lists the exact remaining items. Never mark complete, delivered, or “cleared” while warnings remain. Declare zero warnings only when that fresh MCP `state.warnings` is empty. If the `state` query fails or a needed repair path is unavailable, report the exact blocker; do not invent clearance from silence or older reads.
   - In the final report only, state the checked `project`/`target` and the actual warning count (and list items when non-zero). Passing tests/typecheck is separate evidence from MCP document warnings; never conflate them into a clean delivery.

8. **MCP failure.** If a required MCP read or write fails, stop before dependent code edits and report the blocker. Never bypass MCP by editing the backing project JSON.

## Boundaries

- Planning-only and read-only requests stop before implementation.
- Main, Sub Agent, and Local Agent use `target=main`. Demo Agent uses `target=demo` for Demo records and all Demo writes, and stays within `.Demo/` source; standing project permission lets it read only relevant Main contracts with `target=main` at stage start, never write Main. Local's single narrow code-refactor eligibility does not broaden its project scope.
- This Skill owns the maintenance route, Feature-first gate, impact checklist, post-change MCP sync, and the shared per-reply state gate above; the responsible implementation Skill performs code changes and verification.
- Alpha tags have no compatibility promise; use `version_history` when a task touches versioned data or old tags, and do not add adapters unless the user asks.
- Ordinary code changes never invent version-history entries; only an explicit user-authorized version advance does.
- Remaining in-scope warnings are a hard stop for completion claims, not optional cleanup. Failed or skipped `state` reads also block completion claims.
