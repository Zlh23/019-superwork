---
name: superwork-flow-implementation
description: Implements an authorized Superwork project change while keeping the current Plan, project records, source, and verification aligned. Use when the user asks to build, change, or fix project behavior.
---

# Project Implementation Flow

1. Load `superwork-action-project-context` to identify the project, current Plan, relevant records, source, tests, and existing worktree changes. If the request is to document an existing codebase and `.Superwork/project.json` is absent, load `superwork-action-project-document-bootstrap` to establish and complete the project records before continuing implementation.
   - Before performing an operation, compare its target and effect against the current user's explicit task authorization. Proceed with authorized read-only inspection and reversible routine operations (including authorized restart/recovery) without asking for confirmation again. A device takeover, newly scoped remote write/deployment, or publication is a distinct boundary; do not infer its authorization from permission to inspect or restart.
   - Establish the source baseline from live repository state: read the current Plan tag, the most recent published Tag and its exact commit, current `HEAD`/candidate commit, tracked working-tree changes, and untracked files. Treat `HEAD` as the commit candidate and separately describe dirty/untracked content; never imply a commit SHA includes those changes. When reporting tests, record the report's actual source snapshot/revision and whether Backend currently considers it fresh for the candidate. Historical reports establish results only for their recorded source snapshot; rerun required checks after candidate changes. Do not ask the user to restate facts available from Git, Plan, or Backend reports.
2. Read ProjectValidation's `project-validation-rules` and `.Superwork/test.json`. Treat those records as the project's policy authority.
3. Establish the milestone task before implementation. Use `superwork-action-document-patch` to add or refine the current Plan task, acceptance criteria, related documents, and test targets.
4. Use `superwork-action-relationship-trace` when the change crosses Domain or Environment boundaries. Align the real contract, caller, and project graph before implementation.
5. Use `superwork-action-source-change` for code, configuration, dependency, or Skill source edits. Use `superwork-action-document-patch` for Superwork records; never edit `.Superwork` files directly.
6. Use `superwork-action-test-evidence` for scoped checks and failure analysis. Use `superwork-action-screenshot-qa` when the change affects visible behavior.
7. If a check exposes a defect, return to the relevant record/source step, fix it, and rerun affected checks.
8. Revisit the same Plan task and update its persistent record through Superwork MCP with the implementation summary, collected evidence, and remaining work. Mark it completed only when every documented criterion has evidence; otherwise keep its actual non-completed state and describe the remaining verification.

For remote writes, apply the target project's own gate to every new target and file list: preview first, verify the exact destination and files, and execute only when the current user conversation authorizes that destination and list. This preview gate applies to the write, not unrelated read-only diagnosis. Publication follows the two-stage release Skill; a request or Agent assertion can authorize preparation but only a subsequent explicit user confirmation authorizes publication.

## Outcome-based acceptance

Derive acceptance checks backwards from the user's final observable behavior. For each task, identify which layers apply and keep their results separate:

- **Service startup/connectivity:** the required service starts and the intended caller can reach it.
- **Interface behavior:** the relevant request, response, event, or contract behaves as required.
- **Target application behavior:** the actual application or user-facing workflow produces the requested result.
- **Device/resource recovery:** for each resource category, independently record its baseline before handoff, actual target-side behavior, return result, and restoration in the original environment. Record the resource identity/category, ownership and connection state, relevant driver/local configuration, and original-environment function in the baseline. On the target, exercise the capability that matters and record its observable result: USB/HID input or peripheral function, audio playback and capture as applicable, and camera capture/video as applicable. A moved, enumerated, or connected resource is not proof that its function works. Record return/ownership and original driver/configuration/function recovery separately.

Mark a layer not applicable only with a short reason. For every applicable layer, record passed, failed, or unverified and identify the evidence method (automated test, browser, remote host/real device, or human observation), target and environment, and a run ID, timestamp, or log/observation locator. Keep automated, browser, live-host/device, and human evidence distinct. A passing startup or interface check does not establish target-application behavior. Mock/Fake results establish only the behavior exercised by that automation and never count as live-target or real-device evidence.

Claim end-to-end completion only when there is direct evidence of the requested behavior in the target application or real user endpoint. If that target cannot be accessed, state the access boundary and missing evidence, leave the target-behavior check unverified, and keep the task open whenever that check is required. For a resource handoff, successful use at the target does not establish return or recovery; verify each applicable lifecycle result independently. Keep resource categories independent: USB movement or enumeration does not establish keyboard/input behavior or audio/camera behavior. A pass for one resource category does not pass another category. Fake, Mock, simulated transport, and other non-device tests can verify only the automation contract; real-resource target use, return, and recovery remain unverified until observed on that resource in the named environments.

When diagnosing a failure, keep direct observations, evidence-supported inferences, and unverified hypotheses in separate notes. Link every claim to the specific log, test result, or environment-and-time-stamped observation that supports it. Before changing configuration or architecture, choose the smallest safe check whose possible results distinguish the competing explanations; if it cannot distinguish them, keep the alternatives open. Mark claims as unverified when the relevant environment, device, service, or application cannot be accessed, and state the access boundary and missing evidence. Do not use mock/fake output as evidence of live-target behavior.

## Compact traceable evidence

In the Plan and conversation, summarize each acceptance check as passed, failed, unverified, or not applicable with a short reason. Include the run scope, source state, environment and time or Run ID, evidence class, a report/test ID/log locator, and only the failure reason needed to explain the result. Keep full logs and diagnostics in the existing test report and point to them by Run ID and test ID; preserve history, avoid duplicate log storage, and do not paste the same long output into multiple records. Record automated, browser, remote host/device, target application, and human observation results separately, each with its own locator. Use the current report contract without legacy fallback, aliases, or migration parsing.

## Output

Summarize the changed behavior, files or records, verification evidence, remaining failures, and whether the Plan task is complete. Report the verified feature entry point, observed current service/project status, and shortest executable next action; separate verified facts, unverified limits, incomplete work, and user actions. Report performance or input-experience claims only with actual test conditions, environment, evidence, and results. Keep the summary focused on facts that guide the next action. Do not imply that a historical pass verifies the current source state.
