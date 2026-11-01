---
name: superwork-project-maintenance-review
description: Use only for a semantic audit of a 019 Superwork project: compare source behavior with Features, Interface callers, and graph declarations; diagnose drift and report evidence. For implementation, follow superwork-project-workflow.
---

# Superwork Project Maintenance Review

Use this when the request is to inspect project alignment, explain a suspicious relationship, or identify missing/stale documentation. Source code is evidence of runtime behavior; project documents describe ownership and intent. A clean validator result or plausible diagram does not prove semantic alignment.

## Review

1. Use the requested `projectKey`; call `list_projects` only if unknown. Use `search_project` to find likely relevant documents and source paths, but do not infer that an entity or behavior is absent from search results. Read `read_project_map` for names and diagnostic counts; request `includeDiagnostics: true` for full diagnostic text, `includeGraph: true` for relation/cycle review, and `scope` for a focused Environment or Domain. For a whole-project alignment review, inspect every Domain index so Data coverage is not inferred from a few examples. Read relevant entities with `includeContext: true` when bindings and matching diagnostics are needed, then inspect actual source files and callers.
2. Check that source behavior has an accurate owning Domain and meaningful Feature coverage. Look for user-visible behavior, state changes, constraints, persistence, validation, errors, and lifecycle behavior missing from the Feature sections. Do not create Features for every file/helper; consolidate by behavior an Agent needs to understand.
3. Audit Data coverage and accuracy for each Domain in scope. Inventory its declared Data, then inspect source-owned persistent records, serialized/document shapes, and stable API or cross-Domain payload models. Compare documented fields with the actual definitions and read/write sites, including names, types, requiredness, and meaning. Report stable models missing from Data, stale fields/models, and Data assigned to the wrong Domain; add or correct Data only when changes are in scope. Do not turn every type alias, helper shape, transient component state, derived view model, or another Domain's owned data into a new Data record, and do not duplicate one model across Domains. If a code review spans the whole project, repeat this check across every Domain rather than sampling a few.
4. For each real boundary, trace the definition, invocation point, caller, inputs/outputs, errors, side effects, and constraints. A cross-Domain call or Environment-boundary contract needs the matching Interface and graph binding. A same-Domain call is an implementation detail. A component callback is registered by the caller and invoked by the component; follow the canonical callback and Interface rules in `superwork-project-workflow` instead of inferring direction from prop types.
5. Interpret externality relative to an Environment. An internal caller in another project Environment remains that actual Domain. Only a caller outside the project belongs in `projectGraph.externalEnvironments`. Agent Skill files are not project callers.
6. Compare every declared graph edge with source invocation sites. A bidirectional callback-bearing Interface is not automatically a reciprocal dependency. Report a cycle only when source proves both cross-Domain call directions; do not remove it mechanically. Separate confirmed runtime facts from architectural recommendations.
7. Read the ProjectValidation rules before assessing project-specific alignment. Match changed behavior to its Interface, Domain, Environment, or Project tests. Tests without current evidence are unverified; do not infer success from an old run, an empty warning list, or a document patch.
8. Compare semantic findings with Core diagnostics. Validators can detect structural mismatches but cannot reliably decide whether a Feature explains behavior, a caller is semantically correct, or a cycle reflects real coupling. Request diagnostic details for the inspected scope when counts are nonzero; continue source review when diagnostics are empty.

## Report

Order findings by severity and use this format:

`[Error|Warning] issue — document/interface/feature — source symbol or call site — impact — correction`

Classify each finding as Error (false/incomplete contract that can mislead implementation), Warning (likely drift or missing explanation), or No issue. Finish with concise coverage: Environments/Domains inspected, source areas and Interfaces checked, diagnostics, and anything not inspected. Keep recommendations distinct from proven facts.

## If changes are approved

Follow `superwork-project-workflow` for Roadmap and Launch Plan order, source changes, MCP patches, verification, and final plan reconciliation. Do not duplicate its implementation steps here. Use the MCP patch response for ordinary diagnostics; reread a scoped map only when hierarchy/bindings changed or the next review step needs it. Ask in chat only when a genuine project decision blocks the review; do not leave unresolved placeholders in documents.
