---
name: superwork-flow-ui-repair
description: Diagnoses and repairs a visible Superwork frontend issue using the user's screenshot, live browser state, and before-and-after interaction checks. Use for layout, rendering, selection, loading, or visual feedback bugs.
---

# UI Repair Flow

1. Load `superwork-action-project-context` and `superwork-action-screenshot-qa`; inspect the supplied screenshot and current frontend state.
2. Reproduce the reported state and identify the exact element, boundary, and interaction. If the report is ambiguous, use the screenshot and live UI to narrow it before asking a concise question.
3. Follow `superwork-flow-implementation` to plan and make the source change.
4. Recheck the same viewport and interaction after the change. Capture a new screenshot and compare it with the requested result; check adjacent layout and click behavior for regressions.
5. Record visual and automated evidence in the current Plan. Do not claim completion from source inspection alone when the defect is visible in the frontend.
