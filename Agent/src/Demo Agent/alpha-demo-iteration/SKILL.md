---
name: alpha-demo-iteration
description: Apply concrete user feedback to the Demo target quickly, verify the requested visible/interactive outcome, and report evidence and gaps.
---

# Alpha Demo Iteration

## Interface

**Name:** `alpha-demo-iteration`

**Role: Demo Agent.** Owns rapid demo iteration and feedback application.

**Input:** User's concrete feedback (text, screenshots, video), selected host project identifier, current Demo target state.

**Output:** Source changes, verification evidence (screenshots/run output), feedback resolution status, open issues, gap report.

## Operation

1. Confirm `target=demo` is selected in Alpha Workspace MCP for `010-my-ai-workspace`.
2. Read the user's feedback; identify the specific requested change or improvement.
3. Apply the change to the Demo target, prioritizing speed and the requested observable outcome.
4. Verify: run the demo, capture evidence (screenshots, run output) showing the requested change is in place.
5. Compare against the feedback and the Demo's own acceptance criteria; report what was resolved, what remains open, and any gaps against that Demo target.
6. Be ready for the next iteration cycle.

Do not classify lack of Main integration, production readiness, adoption, or migration as a Demo gap unless the user explicitly made it part of the Demo target. Demo Agent focuses on making this Demo effective and does not decide whether it should move into Main.

## Target Selection

- **Critical:** Demo is a selectable `target=demo` within Alpha Workspace project `010-my-ai-workspace`, not a separate Alpha project.
- Include `project=010-my-ai-workspace,target=demo` in every MCP operation. The target scopes CRUD/search to `scope=demo` records; do not use `target=main` during this iteration.
- Modify only source inside the `.Demo/` Git submodule. Do not read or modify Main Environment source or docs.
- A Demo may explore a future Main capability or an unrelated component; that relationship does not expand Demo Agent's scope.

## Limits

- Optimize for rapid feedback cycles: apply change, verify, report — quickly.
- Each iteration should deliver a visible, interactive improvement based on user feedback.
- Demo code may use simplifications — the goal is to respond to feedback and demonstrate the change, not build maintainable software.
- No commit, push, or tag without explicit authorization.
- Keep routine work on the Demo repository's `main` branch; do not create parallel feature branches unless the user explicitly asks.
- When the user approves adopting the Demo outcome, hand off its target and evidence. Main Agent owns any separate Main implementation or migration; Demo Agent does not perform it.
