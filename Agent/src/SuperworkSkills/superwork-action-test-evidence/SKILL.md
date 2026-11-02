---
name: superwork-action-test-evidence
description: Maps project test targets, runs scoped or full checks, inspects current and historical evidence, diagnoses failures, and records verified results. Use when a change needs testing, a user asks whether tests passed, or release readiness is being assessed.
---

# Test Evidence Action

## Inputs

The changed behavior/files, matching Interface/Domain/Environment/Project targets, and required acceptance criteria.

## Procedure

1. Read the ProjectValidation test catalog and current test freshness. Choose the smallest meaningful scope; use the full project scope for project-wide or release checks.
2. Run the registered test operation and other required checks. Capture the run ID, source revision, target, counts, and relevant output.
3. For each failure, inspect expected versus actual output and trace it to source. Fix only when authorized, then rerun the affected scope.
4. Confirm that results belong to the current source state. Preserve historical runs but do not treat stale or untested cases as passing.
5. Use the designated test reporting interface and document patch workflow to record concise evidence in the right test/run and Plan records.

## Output

Return scope, source revision, pass/fail/untested counts, failures and diagnostics, run ID, and whether the evidence satisfies the Plan. Keep manual semantic review distinct from automated results.
