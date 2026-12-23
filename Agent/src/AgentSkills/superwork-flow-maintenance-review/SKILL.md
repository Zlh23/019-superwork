---
name: superwork-flow-maintenance-review
description: Reviews project documents, source, relationships, and test evidence for problems or alignment gaps.
---

# Read-Only Project Review

Use this workflow for read-only reviews. Give findings in conversation. When asked to record findings, use the project document patch action.

1. Load `superwork-action-project-context` and establish the task's scope. If the task says “whole project,” inspect all Environments and Domains; otherwise stay within the named scope and relevant callers.
2. Read the project's own `project-validation-rules` and `.Superwork/test.json`. Apply the rules recorded for that project instead of inventing or repeating policy.
3. Read the relevant project map and records, including the project's `ProjectRecord.workflows` when onboarding flows or the whole project are in scope. Run the existing document structure diagnostics, then use `superwork-action-relationship-trace` to compare each relevant Data, Feature, Interface, and workflow description with source definitions, runtime callers, diagrams, and cross-Domain calls.
4. Inspect the actual source tree and implementation for the scoped records. Check for undocumented code, stale or unsupported records, mismatched interface direction/bindings, and behavior that does not match its documented contract.
5. Use `superwork-action-test-evidence` to inspect the applicable Interface, Domain, Environment, and Project test records and their latest evidence. Distinguish current evidence from historical passes and from manual semantic checks. Do not run tests or change project state as part of a read-only review.
6. Validate each candidate finding against the source and document evidence. Report only actionable discrepancies; a clean automatic diagnostic does not settle semantic questions, and an unverified suspicion is not a finding.
7. Report the findings by priority. Include the affected record or source location, concrete evidence, and impact. State the inspected scope and any material gap in coverage.

If the user requests a fix, continue through `superwork-flow-implementation`. Confirm a milestone task for code changes and use the review evidence to define acceptance.
