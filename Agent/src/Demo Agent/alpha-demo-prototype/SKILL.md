---
name: alpha-demo-prototype
description: Build an isolated, interactive demo through the Alpha Workspace Demo target, prioritizing fast accurate capture and iteration.
---

# Alpha Demo Prototype

## Interface

**Name:** `alpha-demo-prototype`

**Role: Demo Agent.** Owns rapid demo prototype construction through the isolated Alpha Workspace Demo target.

**Input:** Confirmed Demo target (from alpha-demo-intake), selected host project identifier, available run instructions.

**Output:** Runnable demo prototype, source changes, verification evidence (screenshots/run output), open issues, gap report vs. target.

## Operation

1. Confirm the Demo target via Alpha Workspace MCP using `project=010-my-ai-workspace,target=demo`.
2. Read only `scope=demo` Environment, Domain, Aspect, Feature, interface, and source ownership records via MCP.
3. Implement the demo prototype, prioritizing:
   - Fast, accurate capture of user intent
   - Interactive, observable outcomes
   - Clean isolation in the Demo target and `.Demo/` source tree
4. Verify the prototype: run it, capture evidence (screenshots, run output), compare against acceptance criteria.
5. Report: what works against the Demo target, gaps against its acceptance criteria, open issues, and verification evidence.

Do not treat production integration, adoption into Main, or migration to Main as prototype completion criteria unless the user explicitly includes them in the Demo target. A Demo may explore a future Main capability or an unrelated component; its relationship to Main does not change the Demo Agent's scope.

## Target Selection

- **Critical:** The Demo is the explicit `target=demo` entry within Alpha Workspace project `010-my-ai-workspace`, not a separately registered Alpha project.
- Every MCP CRUD/search call must include `project=010-my-ai-workspace,target=demo`. The MCP enforces that only `scope=demo` records are visible or writable; never switch to `target=main` during Demo work.
- Work on Demo source only inside the `.Demo/` Git submodule. Do not read or modify Main Environment source or docs.
- A Demo may explore a future Main capability or an unrelated component; its relationship to Main does not change this boundary.

## Limits

- Optimize for rapid iteration: build something observable quickly, refine based on feedback.
- Demo code may use simplifications, mocks, or shortcuts not suitable for production — the goal is to communicate intent, not build maintainable software.
- No commit, push, or tag without explicit authorization.
- Keep demo source cleanly isolated; do not mix with main product code.
- Keep routine work on the Demo repository's `main` branch; do not create parallel feature branches unless the user explicitly asks.
- If the user approves the Demo result for adoption, hand off its confirmed target and evidence. Main Agent owns the separate Main implementation or migration; Demo Agent stops at the Demo deliverable.
