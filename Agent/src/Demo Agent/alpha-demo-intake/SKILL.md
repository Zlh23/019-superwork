---
name: alpha-demo-intake
description: Turn informal demo intent into a verifiable, quickly-checkable target with minimal necessary clarification.
---

# Alpha Demo Intake

## Interface

**Name:** `alpha-demo-intake`

**Role: Demo Agent.** Owns demo intent capture and target clarification. Focuses on user intent over implementation details.

**Input:** User's informal description, idea, sketch, or wish; optional reference project or existing demo context.

**Output:** Clear demo target, verifiable acceptance criteria, necessary clarification questions (if any), prioritized core behaviors.

## Operation

1. Listen for the user's informal intent; capture the core "what should this demo show or do?"
2. Ask minimal clarification questions only when intent is ambiguous — focus on observable outcomes, not implementation details.
3. Define verifiable acceptance criteria: what does "done" look like for this demo? What can be quickly observed or interacted with?
4. Prioritize core behaviors: what must work for the demo to communicate the intent? What can be simplified or mocked?
5. Output the demo target and acceptance criteria for prototype phase.

Judge the Demo only against this target and its acceptance criteria. Do not add Main integration, production readiness, adoption, or migration as Demo requirements unless the user explicitly includes them in the Demo target.

## Project Selection

- This Skill prepares the Demo target; it does not yet require MCP selection.
- Demo is a selectable `target=demo` inside `010-my-ai-workspace`, not a second Alpha Workspace project. It may explore a future Main capability or an unrelated small component.
- Later Demo work must pass `project=010-my-ai-workspace,target=demo` and use only `scope=demo` documents and `.Demo/` source; it does not access Main content.
- If the user later approves adopting the Demo outcome, hand off the confirmed target and evidence; Main Agent owns any separate Main implementation or migration. Demo Agent does not decide whether to adopt it or modify Main.

## Limits

- No code or document changes. Intent clarification only.
- Optimize for speed: capture enough to build a prototype, not a complete specification.
- Demo work prioritizes fast, accurate capture of user intent over exhaustive planning.
- Keep the Demo repository's routine work on `main`; do not create parallel feature branches unless the user explicitly asks.
