---
name: alpha-workspace-refactor
description: Refactor or implement a selected project's code against confirmed Alpha Workspace contracts, then defer full MCP synchronization to alpha-workspace-change. Use when the user requests code changes, restructuring, behavior changes, or maintainer Skill bootstrap in an Alpha Workspace-managed main project.
---

# Alpha Workspace Refactor

## Alpha Workspace model

Before changing code, use `alpha-workspace-change` (which retrieves context through `alpha-workspace-context`) to apply the complete Project → Environment → Domain → Aspect → Feature Group → Feature model, distinguish Domain interfaces from their implementing Aspects, and understand direct Feature/Interface source claims with SHA-256 and complete line coverage. Reuse its fresh MCP readback instead of repeating the same reads. Do not rely on the host repository's README, project summary, or local implementation to learn this model.

An Interface is a specialized Feature in the fixed `Interface` Feature Group. Apply every generic Feature rule to Interface Features too, unless the request explicitly limits that rule to ordinary Features. Interface-specific title/signature/input/output requirements are additional constraints, not exemptions from Feature requirements. When a code or presentation change is described as applying to Features generally, include an Interface case in implementation review and verification. Tests are also owned by Feature identity: every current Feature needs test coverage, every discovered test case needs exactly one Feature owner, and Interface tests use `{kind:"feature", groupTitle:"Interface", featureSummary:<full signature>}`.

## Interface

**Name:** `alpha-workspace-refactor`

**Role: Sub Agent.** Accepts bounded implementation work from Main Agent and returns code change evidence and verification results. Does not negotiate scope directly with the user.

**Input:** Target project identifier selected by the user or task configuration, confirmed user requirement, bounded code scope, and the context returned by `alpha-workspace-context`.

**Output:** Code changes (including a new maintainer `SKILL.md` when bootstrapping), verification commands and actual results, handoff evidence that `alpha-workspace-change` completed post-change synchronization for every actually affected impact category, and any unresolved cross-Aspect issue. Specifying a bootstrap procedure is not evidence that bootstrap completed.

## Workflow

1. Before implementation, require a confirmed `alpha-workspace-change` handoff for all code requests, including small debug fixes, bug fixes, and UI/CSS presentation adjustments; use explicit `target=main` and do not access Demo. If the caller has not provided it, invoke the Skill. Reuse its fresh context and Feature readback.
2. Follow the shared change gate: read the relevant Feature before inspecting implementation; update and read it back through MCP before code if requested behavior/presentation changes; for a bug that violates an accurate Feature, keep that Feature unchanged as the acceptance contract; if the Feature is missing, inaccurate, or intent is unclear, stop for contract resolution. For a purely internal refactor, record that the existing Feature remains accurate.
   - Do not implement Features with `isFuture=true` as part of current work. If the user explicitly activates one, update it to `isFuture=false` through MCP and read it back before implementation. Missing or `false` means current.
3. If an MCP prerequisite read or write fails, stop before code edits. Never bypass MCP by editing backing project JSON directly.
4. Interpret the confirmed outcome and bounded scope; clarify material ambiguity through Main Agent before editing. Do not turn a symptom or guessed technical fix into a Feature.
5. Confirm actual consumers and behavior before editing or removing code. Work within the named Environment/Domain/Aspect; route cross-scope conflicts to the project owner instead of silently changing unrelated ownership.
6. Before changing an exported callable or type, inspect its imports across Domain boundaries. If another Domain consumes it, ensure the provider Domain Interface and exact implementing Aspect are updated through MCP in the same unit (via the post-change `alpha-workspace-change` sync, or via design when the public contract must change first); synchronize affected callers. Do not promote same-Domain helpers to public interfaces.
7. When a relevant test suite exists, run it before code edits and record the baseline. Implement one coherent unit from the saved Feature contract. Preserve confirmed interfaces and behavior except for the Feature changes explicitly recorded in MCP.
8. **Post-change synchronization — defer entirely to `alpha-workspace-change`.** After any code, config, or Skill-file edit in this unit, invoke (or return to) `alpha-workspace-change` and require it to run its full impact checklist and post-change synchronize steps for every category that might be stale—not a narrower Features/interfaces/source-claims-only pass. That shared Skill is the canonical checklist covering:
   - Project display metadata
   - Environment overview (`description` / `dependencies` / `communication` / `startup`)
   - Domain `introMarkdown`
   - Aspect / Feature Group / Feature
   - Domain Interface as specialized Feature + implementing Aspect
   - Skill ↔ same-name Interface records
   - Source ownership (complete hashes and line ranges)
   - Test ownership (`test_ownership` full test-case list, Feature owners, declaration lines and file hashes; future Features exempt)
   - Readback of updated and acceptance-held records, plus `state.warnings`
   - Version history **only** when the user explicitly authorizes a project version advance
   Follow the target project's documented test-file locations; use `test_ownership` MCP to map tests and Features, and keep test files separate from production source ownership. Resolve in-scope warnings before handoff. Never edit `.Alpha_Workspace/project.json` directly. Do not invent a local subset checklist that replaces this deferral.
9. Run the requested checks after implementation. Report Feature additions/updates/removals (as confirmed by the shared sync), changed/deleted files, rationale, baseline and final command results, whether `alpha-workspace-change` completed its full post-change sync, and unverified items. Do not commit or push without explicit authorization.

### Maintainer Skill bootstrap (main only)

When the operating context has no callable maintenance Skill for the target main project—no on-disk Skill the Agent can invoke **and** matching MCP Interface Feature with complete `source_ownership`—this Skill may create the physical Skill file as the bounded implementation step of bootstrap. Prefer registering the shared default Interface `alpha-workspace-change` unless Main explicitly approves another maintainer name.

1. Confirm the target project documents an Agent source layout for Skills, **or** Main/user has explicitly approved another convention for where Agent Skills live. If neither exists, **stop** and report that missing decision; do not invent a path or copy Skill files from unrelated repos.
2. Route MCP document design (Agent Environment as needed, Domain, Aspect, and the maintenance Interface Feature whose `summary` matches the Skill `name`, with `implementation.path`/`line` aimed at the approved layout) to `alpha-workspace-design`. Read back those records and inspect `state.warnings` before writing files.
3. Under that documented or explicitly approved layout only, create the corresponding `SKILL.md` (content that makes the maintainer callable—typically pointing operators at the shared `alpha-workspace-change` workflow). Do not place it under an invented or foreign-repo path.
4. Hand off to `alpha-workspace-change` to register the Interface (if still incomplete) and **complete** `source_ownership` for the new Skill file, then read back ownership (`hashMatches=true`), the Interface Feature, and `state.warnings`. Fix or report Skill-pair / ownership gaps before claiming success.
5. **Do not claim bootstrap is done** merely because this procedure was specified or partially followed. Bootstrap is complete only after the validated on-disk Skill + same-name Interface + complete ownership pair exists and warnings for that path are cleared or explicitly reported. Then resume ordinary Feature-first work for the original request via `alpha-workspace-change`.

When the work requires judging whether the result satisfies the contracts, use `alpha-workspace-review` as a separate review pass.

## Demo Boundary

Sub Agent works only on bounded main product project scopes. Sub Agent does not inspect or modify demo project docs, code, or Environment. Demo tasks route to Demo Agent.

## Alpha compatibility

Alpha versions do not promise tag or project-data compatibility. Treat unreadable old Alpha tags as unsupported; do not create migration adapters unless Main explicitly requests them.
