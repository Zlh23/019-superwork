---
name: alpha-demo-prototype
description: Build an isolated, interactive demo through the Alpha Workspace Demo target, prioritizing fast accurate capture and iteration.
---

# Alpha Demo Prototype

## Interface

**Name:** `alpha-demo-prototype`

**Role: Demo Agent.** Owns rapid demo prototype construction through the isolated Alpha Workspace Demo target.

**Input:** Confirmed Demo target (from alpha-demo-intake), selected host project identifier, available run instructions.

**Output:** Runnable demo prototype, source changes, verification evidence (screenshots/run output), open issues, gap report vs. target; Main-integration contract check notes from standing Main read context.

## Operation

1. Confirm the Demo target via Alpha Workspace MCP using `project=010-my-alpha-workspace,target=demo`.
2. Before reading Demo implementation source, use `alpha-workspace-change` with `target=demo` to confirm the relevant Feature. Update and read back changed Demo behavior through MCP first; if the existing Feature is accurate, treat it as the contract.
3. Read any other needed `scope=demo` Environment, Domain, Aspect, interface, and source-ownership records through MCP (`target=demo`).
4. Under this project's **standing, project-level** Main read-only allowance, at prototype start **proactively** read relevant Main integration contracts with `target=main` (Project intro / `versionHistory` guidance, relevant Environment overview fields, Domain/Aspect/Feature/Interface, public HTTP/MCP surfaces, documented integration points such as Demo gitlink delivery and `GET /api/demo/tags|compare`). Read only related content for this Demo; do not scan all Main source. Read a Main source file only when a cited contract points there and understanding requires it.
5. Implement the demo prototype only under `.Demo/`, prioritizing:
   - Fast, accurate capture of user intent
   - Interactive, observable outcomes
   - Clean isolation in the Demo target and `.Demo/` source tree
6. Verify the prototype: run it, capture evidence (screenshots, run output), compare against Demo acceptance criteria.
7. Synchronize actual Demo Feature/interface/source-ownership changes through MCP (`target=demo`); read back the affected Demo records, including unchanged records used for acceptance or attribution, and inspect `state.warnings`.
8. Cross-check against the Main contracts cited in step 4. Report mismatches or required Main adaptations to **Main Agent**; do not modify Main docs, Features, MCP writes, or Main source yourself.
9. Report: what works against the Demo target, gaps against its acceptance criteria, open issues, verification evidence, and any Main-handoff notes.

Do not treat production integration, adoption into Main, or migration to Main as prototype completion criteria unless the user explicitly includes them in the Demo target. A Demo may explore a future Main capability or an unrelated component; read-only Main inspection does not expand write scope.

## Target Selection

- **Critical:** The Demo is the explicit `target=demo` entry within Alpha Workspace project `010-my-alpha-workspace`, not a separately registered Alpha project.
- Every MCP **write** (create/update/delete/configure/replace and Demo source edits) must use `project=010-my-alpha-workspace,target=demo` and stay within `scope=demo` / `.Demo/`.
- **Main read allowance (project-level standing):** MCP `target=main` is allowed for read-only actions at intake/prototype/iteration start without per-task re-application: `status`/`state`/`search`; `environment`/`domain`/`aspect` list|read|search; `version_history` read|search; `source_ownership`/`test_ownership` list|read. Forbidden on Main: create/update/delete/configure/replace/migrateInterfaces, editing `.Alpha_Workspace` JSON by hand, and any Main Environment source changes. This does not grant Main/Sub Agents access to Demo.
- Concrete Main surfaces often relevant to Demo reconnect (cite only what is relevant): Backend Gateway MCP `target` isolation and `GET /api/demo/tags` / `GET /api/demo/compare`; UI ENV Demo compare conventions (Demo on `main` branch, Shanghai-time tags `YY-MM-DD-HH-mm`); Delivery rule that Main publishes only a committed Demo gitlink while Demo Agent delivers Demo content; Alpha `versionHistory` agentRules (no old-Alpha compatibility).
- Escalate to Main Agent when Main contracts, shared UI/protocol, Main source, parent gitlink, or Main release/version must change.

## Limits

- Optimize for rapid iteration: build something observable quickly, refine based on feedback.
- Demo code may use simplifications, mocks, or shortcuts not suitable for production — the goal is to communicate intent, not build maintainable software.
- No commit, push, or tag without explicit authorization.
- Keep demo source cleanly isolated; do not mix with main product code.
- Keep routine work on the Demo repository's `main` branch; do not create parallel feature branches unless the user explicitly asks.
- If the user approves the Demo result for adoption, hand off its confirmed target, evidence, and Main-contract citations. Main Agent owns the separate Main implementation or migration; Demo Agent stops at the Demo deliverable.
