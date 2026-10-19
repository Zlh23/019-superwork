---
name: alpha-workspace-review
description: Independently inspect a selected project's changes against its Alpha Workspace Features, interface contracts, and source ownership; identify concrete defects and warnings without changing files. Use after implementation or when the user asks for an audit or review of an Alpha Workspace-managed project.
---

# Alpha Workspace Review

## Alpha Workspace model

Use `alpha-workspace-context` for the full Project → Environment → Domain → Aspect → Feature Group → Feature model, Domain interface contracts, and SHA-verified source ownership with complete line-level Feature/Interface claims. The target project's live MCP documents and schemas are authoritative; the host repository's README and implementation are not required to understand the model.

## Interface

**Name:** `alpha-workspace-review`

**Role: Sub Agent.** Accepts review tasks from Main Agent and returns findings with evidence. Main Agent retains final acceptance responsibility.

**Input:** Target project identifier selected by the user or task configuration, changed paths or diff, and the Environment/Domain/Aspect scope under review.

**Output:** Findings with severity, exact paths and evidence; contract/ownership gaps; MCP `state.warnings`; checks run and items not verified. This Skill does not modify code or project documents.

## Workflow

1. Use `alpha-workspace-context` to learn the model and retrieve the selected target project's relevant MCP documents and source ownership. Pass the explicit host `project` and `target` on every MCP call; never rely on defaults or infer project-specific identifiers from host docs. If either selection is missing, resolve it before reviewing contracts.
2. For a user request that changes product behavior, verify that the desired outcome was first expressed as an MCP Feature addition, update, or removal and that implementation is evaluated against that saved Feature. Report a missing or contradictory Feature contract as a finding.
   - Exclude Features with `isFuture=true` from current acceptance criteria and defect findings. Missing or `false` means current; review a future Feature only when the request explicitly makes it current and the MCP record has been updated/read back.
3. Compare behavior and changed paths with the confirmed Features and interface inputs/outputs. Verify the owning Aspect and any affected callers.
4. Audit imports and exports that cross Domain boundaries. Each consumed callable or shared type must have one provider Domain Interface and one implementing Aspect with a matching contract. Check for missing, stale, duplicate, or incorrectly owned interfaces, and inspect affected callers. Do not require interfaces for same-Domain helpers.
5. Inspect source ownership hashes and line ranges: every line must be covered exactly once by a direct Feature or Interface owner; Aspect is only an aggregate. Also inspect required Environment/`src`/Domain directories and MCP state warnings. Treat each warning as evidence to report or route, not as an MCP operation failure by default.
6. Report actionable findings first. Separate confirmed defects from risks and unverified questions; cite the smallest relevant file/line or MCP path. Do not silently repair findings during review.

## Demo Boundary

Sub Agent reviews only the selected main product project. Sub Agent does not inspect or modify demo project docs, code, or Environment. Demo review routes to Demo Agent.

## Alpha compatibility

Alpha versions do not promise tag or project-data compatibility. An old unreadable tag is unsupported rather than a finding for missing compatibility unless the user set that expectation.
