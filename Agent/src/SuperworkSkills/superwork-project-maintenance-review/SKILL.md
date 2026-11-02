---
name: superwork-project-maintenance-review
description: Use for a semantic audit of a Superwork project when requested or needed to explain suspected source/document drift. Compare actual behavior with project records and report evidence; use the workflow Skill for implementation.
---

# Superwork Project Maintenance Review

Use this Skill to find semantic mismatches that structural validation cannot decide. Source and call sites are evidence of current behavior; Superwork records express ownership and documented intent. A clean diagnostics result or plausible diagram alone does not establish alignment.

Read the project's `ProjectValidation` Domain, Feature `project-validation-rules`, for authoritative project-specific criteria. This Skill describes review methods; it is not a second copy of the project's directory, contract, test, or release rules. Report project facts in their owning records and keep reusable review instructions here.

## Review method

1. Identify the project and review scope. Read its map and relevant entities; include all Domains when claiming whole-project coverage. Use search to locate candidates, not to prove that no other records exist.
2. Inspect relevant source and callers. Compare implemented behavior and stable data shapes with the owning Domain, Data, and Feature records. Look for important behavior that has no meaningful explanation, stale claims, and information assigned to the wrong owner. Do not turn every helper, transient type, or file into a separate record.
3. Trace each relevant cross-boundary interaction from definition through invocation. Compare the real caller, inputs, outputs, side effects, and error behavior with its Interface and graph binding. Distinguish a same-Domain implementation detail from a boundary contract. Follow callback registration and invocation in source rather than inferring dependency from a prop type.
4. Inspect relevant tests and their latest evidence. Report whether evidence is current and scoped to the behavior under review; do not treat an old pass, clean diagnostics, or document edit as proof of runtime behavior.
5. Compare findings with Core diagnostics. Use diagnostics to identify structural issues, then continue semantic review for questions the validator cannot answer.

## Report findings

Order findings by severity. For each issue, give its document or contract location, the source symbol/call site, the impact, and a concrete correction. Distinguish confirmed runtime facts from recommendations. Classify findings as Error, Warning, or No issue. Finish with concise coverage: Environments/Domains inspected, source areas and Interfaces checked, diagnostics, and anything not inspected.

## If implementation is approved

Use `superwork-project-workflow` for Roadmap and Plan order, document changes through MCP, implementation, verification, and Plan reconciliation. Keep project-specific acceptance criteria in ProjectValidation and do not copy implementation checklists into this review Skill.
