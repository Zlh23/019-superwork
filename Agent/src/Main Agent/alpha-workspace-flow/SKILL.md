---
name: alpha-workspace-flow
description: Route Alpha Workspace requests to phase Skills, including the explicit new-product entry point, and coordinate only the stages needed for the requested outcome.
---

# Alpha Workspace Flow

## Interface

**Name:** `alpha-workspace-flow`

**Role: Main Agent.** Owns stage routing and task coordination. May delegate Refactor, Testing, and Review to Sub Agent but retains final acceptance responsibility.

**Input:** User's request, selected project, current project stage, and any stated limits on planning, implementation, testing, or delivery.

**Output:** A stage-appropriate sequence of Alpha Workspace Skills, current gate/status, and the requested result without running unrequested later stages.

## Routing

| User need | Skill path |
|---|---|
| Understand a project or locate its contracts | `alpha-workspace-context` |
| **Explain what a registered project does and how to start/use it** | **`alpha-workspace-explain` (read-only; combines Project summary, Environment overview, relevant Features and Interfaces)** |
| **Recommend the next steps for an existing project** | **`alpha-workspace-roadmap` (read-only; ranks evidence-backed work, acceptance outcomes, and prerequisites)** |
| **Bring an existing codebase into Alpha Workspace** | **`alpha-workspace-adopt` (inventory evidence → propose structure/Features → user confirms → initialize/update through MCP → validate ownership and warnings)** |
| Plan only: turn a symptom, idea, or wish into testable outcomes | `alpha-workspace-intake`, then stop |
| **Start a new product from an idea through its first verified delivery** | **`alpha-workspace-create`** |
| **Build or iterate a Demo** | **Route to Demo Agent (`alpha-demo-intake` → `alpha-demo-prototype` → `alpha-demo-iteration`), which selects `project=010-my-ai-workspace,target=demo` and stays within `scope=demo` docs and `.Demo/` source** |
| Adopt a user-approved Demo outcome into Main | Main Agent treats this as a separate Main project change, using the approved behavior and evidence handoff; Demo Agent does not migrate or modify Main |
| Execute a product behavior change | `alpha-workspace-intake` → `alpha-workspace-design` → `alpha-workspace-validation` → `alpha-workspace-change` → `alpha-workspace-refactor` |
| Evaluate a technical or product reference | `alpha-workspace-reference` → `alpha-workspace-design` |
| Create or change structure/contracts in an existing project | `alpha-workspace-design` → `alpha-workspace-validation` |
| **Debug, fix a bug, or adjust UI presentation (including small changes)** | **Always start with `alpha-workspace-change`. If the current Feature accurately describes the intended result and code is defective: `alpha-workspace-refactor` → the requested checks. If the intended result changes or its Feature is missing/inaccurate: `alpha-workspace-design` → `alpha-workspace-validation` → `alpha-workspace-refactor` → the requested checks.** |
| Implement or refactor behavior | `alpha-workspace-change` → `alpha-workspace-refactor` → `alpha-workspace-validation` |
| Verify behavior in tests or the real product | `alpha-workspace-testing` |
| Independently assess a change | `alpha-workspace-review` |
| Prepare a complete handoff | `alpha-workspace-delivery` |

## Skill calls

Skills are callable phases, not duplicated checklists. Pass the selected project/target, confirmed decisions, relevant MCP records, and completed evidence to the next Skill. The called Skill performs only its phase, returns its result and status to the caller, and does not restart completed work or ask for known context again. Use the explicit handoffs in each Skill; this table is the routing source of truth.

## Gates

1. Preserve the user's requested scope. A planning-only request ends after its plan; a read-only question does not trigger document or code writes.
   - A read-only “what is this project / how do I use it?” request routes to `alpha-workspace-explain`, not the new-product creation flow.
   - An existing-repository adoption request routes to `alpha-workspace-adopt`. It must distinguish an already registered project with incomplete records from an unregistered repository; only the latter needs MCP `project(action="initialize")`, after user confirmation of its display name and summary.
2. Every implementation request, including small debug fixes, bug fixes, and UI presentation adjustments, passes through `alpha-workspace-change`. If the requested outcome differs from or is missing in the current Feature, use `alpha-workspace-design` to write and read back the Feature delta, then `alpha-workspace-validation` before code. If the Feature accurately states the intended outcome and code is defective, preserve it as the acceptance contract and route directly to `alpha-workspace-refactor`.
3. Implement Main code through `alpha-workspace-refactor`; do not leave the implementation Skill implicit. Internal refactors may proceed through Refactor when the existing Feature remains accurate and that fact is recorded.
4. Run the checks the user requested. Invoke `alpha-workspace-testing` when acceptance testing is requested; if acceptance evidence is necessary to substantiate a user-visible result but was not requested, state that need before treating the result as verified. If testing is outside scope, report the outcome as unverified. Invoke `alpha-workspace-review` only for a requested or explicitly scoped independent review; invoke `alpha-workspace-delivery` when a traceable handoff is requested. Skip irrelevant stages and do not claim skipped work completed.
5. At every MCP step, pass the user-selected host project and explicit `target`; never rely on the tool's `main` default. Follow live schemas and report `state.warnings` separately from operation errors. Never edit backing project JSON directly.
6. **Demo boundary:** Route Demo creation and iteration to Demo Agent. Demo Agent uses explicit MCP `target=demo` within the host project and never switches to `target=main`; Main Agent does not perform Demo CRUD or edit `.Demo/` source during ordinary Demo work. Demo Agent does not decide adoption or migrate results into Main. If the user approves adoption, Main Agent owns a separate Main implementation.
7. If a stage is blocked, preserve completed evidence and report the exact gate and next responsible Skill. Do not proceed as though a failed prerequisite passed.

## Limits

- This Skill routes work; phase Skills own their operations and boundaries.
- No commit, push, tag, publish, or deployment occurs without explicit authorization for that action.
- Treat `isFuture=true` Features as placeholders excluded from current implementation and review until the user activates them and MCP is updated/read back. Alpha versions do not promise compatibility; use structured `version_history` for per-version Agent rules.
