---
name: superwork-action-test-evidence
description: Maps project test targets, runs scoped or full checks, inspects current and historical evidence, diagnoses failures, and records verified results. Use when a change needs testing, a user asks whether tests passed, or release readiness is being assessed.
---

# Test Evidence Action

## Inputs

The changed behavior/files, matching Interface/Domain/Environment/Project targets, and required acceptance criteria.

## Procedure

1. Read the current task and test freshness through Superwork MCP. In 019, each test has a Feature or Interface owner, and task testTargets identify one or more Domains. Preview owned tests in `read_task_context`. Use project scope for project-wide or release checks.
2. Run `run_project_tests` with target kind `task` and the current task ID. Identical native invocations run once. Use `discover_test_suites` to find npm test commands. For a human, Agent or device observation, use `record_acceptance_observation` with the test ID, source revision, environment, outcome, actual result and evidence locator.
3. For each failure, inspect expected versus actual output and trace it to source. Fix only when authorized, then rerun the affected scope.
4. Confirm that results belong to the current source state. Preserve historical runs but do not treat stale or untested cases as passing.
5. Use the designated test reporting interface and document patch workflow to record concise evidence in the right test/run and Plan records.
6. For an automated run, record the acceptance conclusion and Run ID in the task. Keep case details, output, source state, and diagnostics in the test report. Add a brief observation for any acceptance criterion that needs separate manual evidence.
7. Keep automated, browser, remote host/device, target application, and human observation evidence separate. A report Run ID proves only its automated scope; record target-side or human status with its own environment and time/observation locator. Use the current report contract without legacy fallback, aliases, or migration parsing.
8. In diagnosis notes, separate direct observations from inferences and unverified hypotheses. Link each claim to a test ID/run ID and output, log location, or environment-and-time-stamped observation; explain which facts support each inference.
9. Before changing implementation or configuration, prefer the smallest safe test or observation that distinguishes the competing causes. Record its possible distinguishing outcomes; an inconclusive check leaves the alternatives unresolved.
10. When a required environment or target is inaccessible, label that check **unverified**, state the access boundary and missing evidence, and never treat mock/fake output as live-target verification.
11. Build the result from the user's requested behavior backwards. Report applicable service startup/connectivity, interface behavior, target-application behavior, and device/resource recovery as separate checks; explain any not-applicable layer. For each, record passed/failed/unverified, evidence method (automation, browser, live host/device, or human), target/environment, and run/time/log locator. A green lower layer cannot stand in for target behavior, and Mock/Fake results do not establish live behavior.
12. For each handed-off resource category, capture four separate results: pre-handoff baseline (identity/category, ownership/connection, relevant driver/local configuration, and original-environment function); target-side behavior for the capability actually needed; return result (including ownership/connection); and original-environment driver/configuration/function recovery. Keep USB/HID input or peripheral function, audio playback/capture, and camera capture/video as separate checks where applicable. Movement or enumeration alone is not a functional pass. Do not infer one resource category's result from another. If the real resource was not operated, mark its live checks untested/unverified even when Fake/Mock or simulated transport tests pass.

## Output

Return the acceptance conclusion and Run ID. Explain any failed or unverified outcome that affects completion. Claim end-to-end completion when direct evidence covers the target application's behavior.
