---
name: superwork-flow-maintenance-review
description: Performs a read-only review of an existing project's documents, source, relationships, and test evidence. Use when a normal Plan task asks the ProjectAgent to inspect a project for problems or alignment gaps; report evidence-backed findings through the task conversation.
---

# Read-Only Project Review

Use this workflow when a normal Plan task asks the ProjectAgent to review a project. This Skill describes the review method; it does not introduce a separate review queue, record type, API, or approval flow. Keep the task and its results in the existing Plan task and Agent conversation.

1. Load `superwork-action-project-context` and establish the task's scope. If the task says “whole project,” inspect all Environments and Domains; otherwise stay within the named scope and relevant callers.
2. Read the project's own `project-validation-rules`. Apply the rules recorded for that project instead of inventing or repeating policy.
3. Read the relevant project map and records. Run the existing document structure diagnostics, then use `superwork-action-relationship-trace` to compare each relevant Data, Feature, and Interface record with source definitions, runtime callers, diagrams, and cross-Domain calls.
4. Inspect the actual source tree and implementation for the scoped records. Check for undocumented code, stale or unsupported records, mismatched interface direction/bindings, and behavior that does not match its documented contract.
5. Use `superwork-action-test-evidence` to inspect the applicable Interface, Domain, Environment, and Project test records and their latest evidence. Distinguish current evidence from historical passes and from manual semantic checks. Do not run tests or change project state as part of a read-only review.
6. Validate each candidate finding against the source and document evidence. Report only actionable discrepancies; a clean automatic diagnostic does not settle semantic questions, and an unverified suspicion is not a finding.
7. Return a prioritized report in the existing task conversation. For every finding include severity, affected record or path and line, concrete evidence, user or maintenance impact, and a suggested next action. Also state the inspected scope and material areas not inspected. If no findings remain, say so and summarize the checks performed.

The review is read-only: do not edit source, Superwork documents, tests, the Plan, or project settings. If the user wants a finding fixed, create or use a normal Plan task and continue through `superwork-flow-implementation`; preserve the review evidence for acceptance.
