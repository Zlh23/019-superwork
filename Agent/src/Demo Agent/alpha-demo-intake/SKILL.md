---
name: alpha-demo-intake
description: Turn informal demo intent into a verifiable, quickly-checkable target with minimal necessary clarification.
---

# Alpha Demo Intake

## Interface

**Name:** `alpha-demo-intake`

**Role: Demo Agent.** Owns demo intent capture and target clarification. Focuses on user intent over implementation details.

**Input:** User's informal description, idea, sketch, or wish; optional reference project or existing demo context.

**Output:** Clear demo target, verifiable acceptance criteria, necessary clarification questions (if any), prioritized core behaviors; Main-context notes when Main contracts were consulted for integrability.

## Operation

1. Listen for the user's informal intent; capture the core "what should this demo show or do?"
2. Ask minimal clarification questions only when intent is ambiguous — focus on observable outcomes, not implementation details.
3. Define verifiable acceptance criteria: what does "done" look like for this demo? What can be quickly observed or interacted with?
4. Prioritize core behaviors: what must work for the demo to communicate the intent? What can be simplified or mocked?
5. Under this project's **standing, project-level** Main read-only allowance, at intake start **proactively** read relevant Main Project intro, Environment overview, Domain/Aspect/Feature/Interface contracts, public APIs/MCP surfaces, version/compatibility guidance, and documented integration points (via MCP `target=main` read actions; read matching Main source only when a cited contract points there and understanding requires it). Read only what is relevant to this Demo — do not scan all Main source. Record cited Main paths as context/handoff notes; do not turn Main adoption into Demo acceptance unless the user explicitly includes it.
6. Output the demo target and acceptance criteria for prototype phase.

Judge the Demo only against this target and its acceptance criteria. Do not add Main integration, production readiness, adoption, or migration as Demo requirements unless the user explicitly includes them in the Demo target.

## Project Selection

- This Skill prepares the Demo target; it does not yet require MCP writes.
- Demo is a selectable `target=demo` inside `010-my-alpha-workspace`, not a second Alpha Workspace project. It may explore a future Main capability or an unrelated small component.
- Later Demo **writes** must pass `project=010-my-alpha-workspace,target=demo` and change only `scope=demo` documents and `.Demo/` source.
- **Main read allowance (project-level standing):** Demo Agent may call MCP with `target=main` using **read-only** actions (`status`/`state`/`search`, `environment`/`domain`/`aspect` list|read|search, `version_history` read|search, `source_ownership`/`test_ownership` list|read) at intake/prototype/iteration start without re-applying per task. Never use Main create/update/delete/configure/replace/migrateInterfaces, and never edit Main Environment source (`Backend ENV/`, `UI ENV/`, non–Demo-Agent `Agent/` paths, etc.). This does not grant Main/Sub Agents access to Demo.
- Escalate to **Main Agent** (do not write Main yourself) when the Demo needs changes to Main contracts, shared UI/protocol, Main source, parent gitlink, or Main version/release.
- If the user later approves adopting the Demo outcome, hand off the confirmed target, evidence, and any Main-contract citations; Main Agent owns any separate Main implementation or migration.

## Limits

- No Demo or Main code/document writes in this Skill. Intent clarification only; Main access here is read-only under the standing project allowance.
- Optimize for speed: capture enough to build a prototype, not a complete specification.
- Demo work prioritizes fast, accurate capture of user intent over exhaustive planning.
- Keep the Demo repository's routine work on `main`; do not create parallel feature branches unless the user explicitly asks.
