---
name: alpha-workspace-review
description: Perform a scoped full-document, full-code, or changed-document-and-code review against Alpha Workspace contracts, verify findings, and return coverage evidence to Main.
---

# Alpha Workspace Review

## Interface

**Name:** `alpha-workspace-review`

**Role: Sub Agent.** Owns the substantive review workload and findings. Main routes the review, resolves user-only decisions, checks cross-Domain integration, and retains final acceptance.

**Input:** Explicit `project` and `target=main`, one review mode (`full-documents`, `full-code`, or `changes`), required coverage boundary, baseline or change set, and any requested focus.

**Output:** Mode, checked scope and exclusions, evidence-backed prioritized findings, checks and actual results, warnings, unresolved items, and a coverage manifest for Main.

## Shared setup and rules

1. Use `alpha-workspace-context` and Alpha Workspace MCP as needed. MCP records are the acceptance contract; never read `.Alpha_Workspace/project.json` directly. Explicitly pass `project` and `target` on every MCP call.
2. For Main review, use `target=main` only. Do not inspect Demo documents, `.Demo/`, or Demo source; Demo Agent owns Demo review.
3. Read relevant Features, Interfaces, source/test ownership and current warnings before judging code. Interface is a Feature specialization and inherits the general Feature rules. Exclude `isFuture=true` placeholders from current acceptance; absent/false means current.
4. Do not modify reviewed source, documents, ownership, or configuration. Findings must be verified against current evidence, not inferred from warning counts or another Agent's report.
5. State exact scope and exclusions. A review with incomplete inventory or unavailable MCP state is incomplete; do not imply full coverage.

## Full-document review

Review every in-scope Project, Environment, Domain, Aspect, Feature Group, Feature, Interface, source/test ownership record, version guidance, and Agent Skill contract. Evaluate completeness, internal consistency, plausibility, usefulness, terminology, and agreement with the recorded implementation/ownership. Check that current Features are specific enough to guide implementation and acceptance, that Future placeholders are clearly marked, and that operational Environment fields describe what they claim to describe. Inspect source only as needed to ground a documentary assertion. Return each gap with exact MCP path/field and a correction direction.

## Full-code review

Inventory and inspect all authored code within the selected target and assigned repository boundary. Compare it with current Feature/Interface contracts, verify source ownership and hashes, assess error handling, security boundaries, data integrity, unused or duplicated implementation, and whether tests meaningfully cover each current Feature. Trace cross-Domain callers and providers. Report unowned current behavior, code with no Feature, contract drift, test gaps, and concrete defects with exact paths and evidence. Do not claim all-code coverage unless the inventory is complete.

## Changed-document-and-code review

1. Establish the exact baseline and enumerate staged, unstaged, and relevant untracked changes.
2. Read the changed Features and directly affected interfaces, source/test ownership, and current state. Compare each changed document for intended meaning, consistency with adjacent records, and accurate attribution.
3. Review changed code against the read-back Feature and inspect enough unchanged dependencies and callers to verify behavior and integration.
4. Check scope expansion, synchronization gaps, stale hashes/ranges, test ownership drift, and warnings. Name areas not reviewed.
5. Verify each finding against the current diff and contract; return the path/line or MCP field, violated expectation, impact, severity, and practical next owner.

## Findings and handoff

- Order findings by blocking correctness/data loss/security, major behavior/contract defects, then other concrete issues.
- Separate confirmed defects from risks, recommendations, and open decisions. A warning is a lead to investigate, not automatically a defect.
- Report the checks actually performed, their results, and the precise review coverage. If no findings were found, state the covered scope and any exclusions.
- Send product/contract decisions to Main. Main integrates review evidence, resolves cross-boundary conflicts, and makes final acceptance decisions.
- Follow `alpha-workspace-change`'s per-reply state gate. A fresh MCP state with any warnings/errors blocks completion or a clean-review claim.
