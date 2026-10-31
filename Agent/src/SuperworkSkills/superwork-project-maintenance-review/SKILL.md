---
name: superwork-project-maintenance-review
description: Use only for a semantic audit of a 019 Superwork project: compare source behavior with Features, Interface callers, and graph declarations; diagnose drift and report evidence. For implementation, follow superwork-project-workflow.
---

# Superwork Project Maintenance Review

Use this when the request is to inspect project alignment, explain a suspicious relationship, or identify missing/stale documentation. Source code is evidence of runtime behavior; project documents describe ownership and intent. A clean validator result or plausible diagram does not prove semantic alignment.

## Review

1. Use the requested `projectKey`; call `list_projects` only if unknown. Read `read_project_map` for names and diagnostics. Request `includeGraph: true` only for relation/cycle review, and use `scope` for a focused Environment or Domain. Read only the relevant entities, then inspect their actual source files and callers.
2. Check that source behavior has an accurate owning Domain and meaningful Feature coverage. Look for user-visible behavior, state changes, constraints, persistence, validation, errors, and lifecycle behavior missing from the Feature sections. Do not create Features for every file/helper; consolidate by behavior an Agent needs to understand.
3. For each real boundary, trace the definition, invocation point, caller, inputs/outputs, errors, side effects, and constraints. A cross-Domain call or Environment-boundary contract needs the matching Interface and graph binding. A same-Domain call is an implementation detail. A component callback is registered by the caller and invoked by the component; follow the canonical callback and Interface rules in `superwork-project-workflow` instead of inferring direction from prop types.
4. Interpret externality relative to an Environment. An internal caller in another project Environment remains that actual Domain. Only a caller outside the project belongs in `projectGraph.externalEnvironments`. Agent Skill files are not project callers.
5. Compare every declared graph edge with source invocation sites. A bidirectional callback-bearing Interface is not automatically a reciprocal dependency. Report a cycle only when source proves both cross-Domain call directions; do not remove it mechanically. Separate confirmed runtime facts from architectural recommendations.
6. Read the ProjectValidation rules before assessing project-specific alignment. Match changed behavior to its Interface, Domain, Environment, or Project tests. Tests without current evidence are unverified; do not infer success from an old run, an empty warning list, or a document patch.
7. Compare semantic findings with Core diagnostics. Validators can detect structural mismatches but cannot reliably decide whether a Feature explains behavior, a caller is semantically correct, or a cycle reflects real coupling. Continue source review when diagnostics are empty.

## Report

Order findings by severity and use this format:

`[Error|Warning] issue — document/interface/feature — source symbol or call site — impact — correction`

Classify each finding as Error (false/incomplete contract that can mislead implementation), Warning (likely drift or missing explanation), or No issue. Finish with concise coverage: Environments/Domains inspected, source areas and Interfaces checked, diagnostics, and anything not inspected. Keep recommendations distinct from proven facts.

## If changes are approved

Follow `superwork-project-workflow` for Roadmap and Launch Plan order, source changes, MCP patches, verification, and final plan reconciliation. Do not duplicate its implementation steps here. Use the MCP patch response for ordinary diagnostics; reread a scoped map only when hierarchy/bindings changed or the next review step needs it. Ask in chat only when a genuine project decision blocks the review; do not leave unresolved placeholders in documents.
