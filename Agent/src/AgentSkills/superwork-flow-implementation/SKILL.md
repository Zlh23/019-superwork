---
name: superwork-flow-implementation
description: Implements an authorized Superwork project change while keeping the current Plan, project records, source, and verification aligned. Use when the user asks to build, change, or fix project behavior.
---

# Project Implementation Flow

1. Load `superwork-action-project-context` to identify the project, current Plan, relevant records, source, tests, and existing worktree changes. If the request is to document an existing codebase and `.Superwork/project.json` is absent, load `superwork-action-project-document-bootstrap` to establish and complete the project records before continuing implementation.
   - Before performing an operation, compare its target and effect against the current user's explicit task authorization. Proceed with authorized read-only inspection and reversible routine operations (including authorized restart/recovery) without asking for confirmation again. A device takeover, newly scoped remote write/deployment, or publication is a distinct boundary; do not infer its authorization from permission to inspect or restart.
   - Inspect the relevant worktree changes before editing. Check the current branch, commit, and Tag history when required for version comparison or delivery. When reporting tests, identify the source state the report covers.
2. For code changes, use the task's acceptance criteria and test targets to locate the applicable ProjectValidation rules and test records.
3. Confirm the milestone task before changing project code. For documentation-only requests, update the relevant documents directly. Use `superwork-action-document-patch` for Superwork records.
4. Use `superwork-action-relationship-trace` when the change crosses Domain or Environment boundaries. Align the real contract, caller, and project graph before implementation.
5. Use `superwork-action-source-change` for code, configuration, dependency, or Skill source edits. Use `superwork-action-document-patch` for Superwork records; never edit `.Superwork` files directly.
6. For each substantive change, read the project's `ProjectRecord.workflows`. If the change adds or alters a repeatable person/Agent flow, proactively add or revise its complete project workflow description through `superwork-action-document-patch`; a separate request to maintain documentation is not required. Preserve other guides and update the Plan's related documents when applicable.
7. When MCP server/tool code or its connection configuration changes, run `superwork-action-refresh-mcp-skills` after implementation checks to restart/reconnect and verify the active tool list. After any Skill source change, use the same action to synchronize the real install copy and identify the required fresh-session check. Project record data changes alone do not require either refresh.
8. After every source, configuration, Skill, or project-record change, use `superwork-action-test-evidence` to run every project test that is untested, stale, or failed. This project-wide unfinished selection is required even when the user did not separately ask for testing; do not limit it to the current task, changed Domain, or changed test IDs. If a failure belongs to the requested change, fix it and rerun the project-wide unfinished selection. Report unrelated failures without changing them unless authorized. For UI changes, summarize the affected screen and interaction for the user to check in actual use; that review supplements automated checks where they apply.
9. If a check exposes a defect, return to the relevant record/source step, fix it, and rerun affected checks.
10. A task status can become `completed` only by calling `complete_project_task`, which reruns its registered test scope at completion time and records the successful Run ID as evidence. Do not use `apply_project_roadmap_changes`, `apply_project_roadmap_patch`, or a UI status editor to mark a task complete. Any failed, review, untested, empty-scope, or execution-error outcome leaves the task open; fix the cause and call the completion action again.
11. For code work, update its persistent record through Superwork MCP with the implementation summary, collected evidence, and remaining work. Use the applicable implementation checks to decide whether to close the task. Report the UI review as a user check until the user has confirmed it.

For new deployment destinations, preview and verify the destination and file list against the user's authorization. For an explicit request to publish the current version, call the `publish_project_release` MCP tool.

## Outcome-based acceptance

Derive acceptance checks backwards from the user's final observable behavior. For each task, identify which layers apply and keep their results separate:

- **Service startup/connectivity:** the required service starts and the intended caller can reach it.
- **Interface behavior:** the relevant request, response, event, or contract behaves as required.
- **Target application behavior:** when the request includes live verification, check whether the application produces the requested result. For UI modifications, the user checks the visual and interaction experience in actual use.
- **Device/resource recovery:** for each resource category, independently record its baseline before handoff, actual target-side behavior, return result, and restoration in the original environment. Record the resource identity/category, ownership and connection state, relevant driver/local configuration, and original-environment function in the baseline. On the target, exercise the capability that matters and record its observable result: USB/HID input or peripheral function, audio playback and capture as applicable, and camera capture/video as applicable. A moved, enumerated, or connected resource is not proof that its function works. Record return/ownership and original driver/configuration/function recovery separately.

Mark a layer not applicable only with a short reason. For every applicable layer, record passed, failed, or unverified and identify the evidence method (automated test, browser, remote host/real device, or human observation), target and environment, and a run ID, timestamp, or log/observation locator. Keep automated, browser, live-host/device, and human evidence distinct. A passing startup or interface check does not establish target-application behavior. Mock/Fake results establish only the behavior exercised by that automation and never count as live-target or real-device evidence.

Claim end-to-end completion only when there is direct evidence of the requested behavior in the target application or real user endpoint. If that target cannot be accessed, state the access boundary and missing evidence, leave the target-behavior check unverified, and keep the task open whenever that check is required. For a resource handoff, successful use at the target does not establish return or recovery; verify each applicable lifecycle result independently. Keep resource categories independent: USB movement or enumeration does not establish keyboard/input behavior or audio/camera behavior. A pass for one resource category does not pass another category. Fake, Mock, simulated transport, and other non-device tests can verify only the automation contract; real-resource target use, return, and recovery remain unverified until observed on that resource in the named environments.

When diagnosing a failure, keep direct observations, evidence-supported inferences, and unverified hypotheses in separate notes. Link every claim to the specific log, test result, or environment-and-time-stamped observation that supports it. Before changing configuration or architecture, choose the smallest safe check whose possible results distinguish the competing explanations; if it cannot distinguish them, keep the alternatives open. Mark claims as unverified when the relevant environment, device, service, or application cannot be accessed, and state the access boundary and missing evidence. Do not use mock/fake output as evidence of live-target behavior.

## Compact traceable evidence

For test runs, record the acceptance conclusion and Run ID in the Plan. Use the test report for case results, logs, source state, and diagnostics. Capture environment evidence in the executable check. Inspect failures and pending reviews only. Resolve reviews against their original run ID.

## Output

Summarize the changed behavior, files or records, verification evidence, remaining failures, and whether the Plan task is complete. Report the verified feature entry point, observed current service/project status, and shortest executable next action; separate verified facts, unverified limits, incomplete work, and user actions. Report performance or input-experience claims only with actual test conditions, environment, evidence, and results. Keep the summary focused on facts that guide the next action. Do not imply that a historical pass verifies the current source state.
