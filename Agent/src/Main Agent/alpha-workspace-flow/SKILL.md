---
name: alpha-workspace-flow
description: Route an Alpha Workspace project request to the right phase-specific Skills and coordinate only the stages needed for the user's requested outcome.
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
| Plan only: turn a symptom, idea, or wish into testable outcomes | `alpha-workspace-intake`, then stop |
| **Build or iterate a Demo** | **Route to Demo Agent (`alpha-demo-intake` → `alpha-demo-prototype` → `alpha-demo-iteration`), which selects `project=010-my-ai-workspace,target=demo` and stays within `scope=demo` docs and `.Demo/` source** |
| Adopt a user-approved Demo outcome into Main | Main Agent treats this as a separate Main project change, using the approved behavior and evidence handoff; Demo Agent does not migrate or modify Main |
| Execute a product behavior change | `alpha-workspace-intake` → `alpha-workspace-design` → `alpha-workspace-validation` → `alpha-workspace-refactor` |
| Evaluate a technical or product reference | `alpha-workspace-reference` → `alpha-workspace-design` |
| Create or change project structure/contracts | `alpha-workspace-design` → `alpha-workspace-validation` |
| Implement or refactor behavior | `alpha-workspace-context` → Feature delta via MCP and read-back → `alpha-workspace-refactor` → `alpha-workspace-validation` |
| Verify behavior in tests or the real product | `alpha-workspace-testing` |
| Independently assess a change | `alpha-workspace-review` |
| Prepare a complete handoff | `alpha-workspace-delivery` |

## Gates

1. Preserve the user's requested scope. A planning-only request ends after its plan; a read-only question does not trigger document or code writes.
2. For any user-visible behavior change, capture the intent with `alpha-workspace-intake` when needed, then have Design or Refactor write the Feature addition/update/removal through the selected project's MCP and read it back before dependent code changes.
3. Validate design records before implementation when the change adds or changes contracts. Internal refactors may proceed when the existing Feature is still accurate and that fact is recorded.
4. After implementation, run the requested checks. Use Testing for acceptance, Review for an independent contract/code pass, and Delivery for a traceable handoff. Skip stages that are irrelevant to the requested outcome; do not report them as completed.
5. At every MCP step, use the user-selected target project, follow live schemas, and report `state.warnings` separately from operation errors. Never edit the backing project JSON directly.
6. **Demo boundary:** Route Demo creation and iteration to Demo Agent. Demo Agent uses the explicit MCP `target=demo` within the host project and never switches to `target=main`; Main Agent does not perform Demo CRUD or edit `.Demo/` source during ordinary Demo work. Demo Agent evaluates only the Demo's confirmed target and acceptance criteria; it does not decide adoption or migrate results into Main. If the user approves adoption, Demo Agent hands off the behavior and evidence; Main Agent owns any separate Main implementation.
7. If a stage is blocked, preserve completed evidence and report the exact gate and next responsible Skill. Do not proceed as though a failed prerequisite passed.

## Limits

- This Skill routes work; the phase Skill owns the operation and its boundaries.
- No commit, push, tag, publish, or deployment occurs without explicit authorization for that action.
