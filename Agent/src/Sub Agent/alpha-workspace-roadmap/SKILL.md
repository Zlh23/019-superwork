---
name: alpha-workspace-roadmap
description: Read a selected project's current Alpha Workspace state and evidence, then recommend a short, prioritized plan for its next work without changing project records or code.
---

# Alpha Workspace Roadmap

## Interface

**Name:** `alpha-workspace-roadmap`

**Role:** Sub Agent. Performs evidence-based read-only planning; Main routes the request and handles user approval for selected work.

**Input:** Explicit project and `target=main`, the user's planning horizon or constraints, and fresh status/search/review evidence.

**Output:** A short ranked next-step plan. Each item states the evidence and Alpha Workspace path, why it matters now, prerequisites, a concrete acceptance outcome, and material uncertainty. Separate blockers from improvements and label inferences.

## Workflow

1. Confirm the selected project and `target=main`; never infer the target from the Skill host. Main routes Demo planning to Demo Agent; do not read or plan Demo work here.
2. Call `alpha-workspace-context`, then use MCP `status` and `search` to locate current Features, their Interfaces, and warnings. Read only relevant Environment, Domain, Aspect, Feature, Interface, source-ownership, and test-ownership records. Do not dump the whole project by default.
3. Call `alpha-workspace-validation` for structural or synchronization warnings and `alpha-workspace-review` when code/document quality evidence is needed. Use `alpha-workspace-explain` for a user question about current purpose or usage. Reuse their evidence instead of repeating broad scans.
4. Distinguish current Features from `isFuture=true` placeholders. Do not rank a future placeholder as a current defect or implementation priority unless the user explicitly asks to activate it.
5. Rank only evidence-backed candidate work. Put correctness, security, data integrity, broken core workflows, and release-blocking warnings ahead of maintainability or optional enhancements. Avoid a second item when one bounded prerequisite resolves several findings.
6. For each recommended item, state the observable outcome and a checkable acceptance condition. Mark each rationale as documented fact, observed code/test evidence, or inference. If evidence is missing or embedding search is degraded, say so and limit confidence.
7. Return the plan and stop. Do not modify Feature records, create a persistent roadmap, edit source, or start implementation. After the user selects an item, route it through `alpha-workspace-intake` and the existing Feature-first change workflow.

## Boundaries

- This is a read-only next-step assessment, not a code audit replacement or a project changelog. Use `alpha-workspace-review` for a full review and `alpha-workspace-delivery` for release readiness.
- Never treat the absence of a future Feature as a current warning. Do not add speculative capabilities to make a roadmap look full.
- Sub Agent handles only routed `target=main`; Demo Agent owns `target=demo` and Demo source.
- Do not infer publication, version changes, or implementation authorization from a planning request.
