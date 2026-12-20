---
name: superwork-action-test-evidence
description: Maps project test targets, runs scoped or full checks, inspects current and historical evidence, diagnoses failures, and records verified results. Use when a change needs testing, a user asks whether tests passed, or release readiness is being assessed.
---

# Test Evidence Action

## Inputs

The changed behavior/files, matching Interface/Domain/Environment/Project targets, and required acceptance criteria.

## Procedure

1. Define each test once in the project test catalog. Bind its owner, targets, verification, expectedOutput, workingDirectory, command vector, files and judge. Include the executable assertion code in the declared files. Use exit-code for deterministic assertions. For json, the program emits a final stdout line with state (passed, failed or review), a nonempty reason and optional evidence locator. Use review when collected evidence needs interpretation. A broken command or invalid result fails.
2. Run tests after every project source, configuration, Skill, or project-record change; testing is part of implementation and does not require a separate user request. Use `run_project_tests` with `selection: "unfinished"`. This is the default for every test occasion, including task completion preparation: it executes every untested, stale, or failed registered test across the project, not only tests related to the current change. Unrelated tests still run; report their failures with evidence, then leave unrelated failures untouched unless the user asks to address them. Do not substitute a task, Domain, or test ID scope for this project-wide unfinished selection. Use `selection: "all"` only when every registered test must be rerun, including current passing tests. Never reconstruct commands from prose.
3. A Plan task can become `completed` only through `complete_project_task`. That tool runs the task's registered test scope on every completion attempt and writes the status only when the new report is complete, nonempty, and fully passed. Generic Roadmap changes, status updates and JSON Patch must never set task completion. Failed, review, untested, empty-scope or execution-error outcomes leave the task open. A prior passing run does not replace the completion-time run.
4. Read the summary and exceptions. Reuse pendingReviews with their original runId. A null runId means no command was needed. Passed cases are recorded automatically. Skip their logs and individual acknowledgements.
5. Inspect only failed and review cases using read_project_test_run with runId and testId. Request raw events only if necessary. For failures in the requested change's scope, diagnose and fix within authorization, then rerun the project-wide unfinished selection. Leave unrelated failures unchanged and report them clearly. Treat unexecuted cases as incomplete; do not omit a relevant check because the user did not explicitly ask to test, and do not omit other unfinished tests because they seem unrelated to the current change.
6. For a current pending review, inspect evidence and call resolve_test_review with projectKey, runId, testId, decision (accepted or rejected), rationale and evidence. If evidence is insufficient leave it pending. Rerun stale cases. Do not submit manual results.
7. Record a compact conclusion and Run ID in the task. Keep raw output in the run report. Distinguish real target evidence from simulated evidence.
8. In diagnosis notes, separate direct observations from inferences and unverified hypotheses. Link each claim to a test ID/run ID and output, log location, or environment-and-time-stamped observation; explain which facts support each inference.
9. Before changing implementation or configuration, prefer the smallest safe test or observation that distinguishes the competing causes. Record its possible distinguishing outcomes; an inconclusive check leaves the alternatives unresolved.
10. When a required environment or target is inaccessible, label that check **unverified**, state the access boundary and missing evidence, and never treat mock/fake output as live-target verification.
11. Build the result from the user's requested behavior backwards. Report applicable service startup/connectivity, interface behavior, target-application behavior, and device/resource recovery as separate checks; explain any not-applicable layer. For each, record passed/failed/unverified, evidence method (automation, browser, live host/device, or human), target/environment, and run/time/log locator. A green lower layer cannot stand in for target behavior, and Mock/Fake results do not establish live behavior.
12. For each handed-off resource category, capture four separate results: pre-handoff baseline (identity/category, ownership/connection, relevant driver/local configuration, and original-environment function); target-side behavior for the capability actually needed; return result (including ownership/connection); and original-environment driver/configuration/function recovery. Keep USB/HID input or peripheral function, audio playback/capture, and camera capture/video as separate checks where applicable. Movement or enumeration alone is not a functional pass. Do not infer one resource category's result from another. If the real resource was not operated, mark its live checks untested/unverified even when Fake/Mock or simulated transport tests pass.

## Output

Return the acceptance conclusion and Run ID. Explain any failed or unverified outcome that affects completion. Claim end-to-end completion when direct evidence covers the target application's behavior.
