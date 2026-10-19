---
name: alpha-workspace-change
description: Route implementation requests, including small debugging, bug fixes, and UI presentation tweaks, through the relevant Feature contract before code and synchronize affected records through Alpha Workspace MCP afterward.
---

# Alpha Workspace Change

## Interface

**Name:** `alpha-workspace-change`

**Input:** The selected host project and target, user intent or observed defect, relevant Feature/context records, and scope limits.

**Output:** A confirmed Feature contract or Feature delta with its MCP readback, an implementation handoff, and post-change readback of affected Features, interfaces, source ownership, and warnings.

## Workflow

1. Use `alpha-workspace-context` with explicit `project` and `target`, unless the caller passes fresh, target-scoped MCP context and Feature readback from the current task. Search for the relevant Feature if its path is unknown, then ensure its current record has been read before inspecting implementation code. Do this for all implementation requests, including a one-line debug fix, a small bug, and a visual or CSS adjustment.
   - When working on versioned contracts or old tags in `010-my-ai-workspace`, read the `version_history` MCP value for manual legacy handling. This guide does not authorize automatic migrations or edits to historical records.
2. Classify the request against the Feature:
   - If the requested observable behavior or presentation changes, update the Feature through MCP and read it back before code.
   - If actual behavior violates a Feature that still accurately describes the intended result, keep that Feature as the acceptance contract and fix the implementation without changing the Feature.
   - If the Feature is missing, inaccurate, or the intended behavior is unclear, stop at the contract gate; resolve intent and update/read back the Feature before code.
   - For a purely internal refactor, identify the still-accurate Feature and record that behavior is unchanged.
   - Treat `isFuture=true` as a future placeholder, not a current implementation or review requirement. If the user explicitly asks to start it, first update it through MCP to `isFuture=false`, read it back, and only then route implementation.
   - When source lines change, ensure each affected file's complete ownership claim set still covers every line exactly once, directly through Features or Interfaces, and confirm its hash only after reviewing the new line mapping. Aspect is an aggregate, never a direct owner.
3. Route implementation only after the contract gate. For `target=main`, use the Main/Sub design and implementation Skills. For `target=demo`, the Demo Agent owns the Demo Feature update through MCP and only modifies Demo source; do not route Demo work through Main-only design or access `target=main`.
4. After implementation, synchronize actual Feature, interface, and source-ownership changes through MCP. Read back the affected Feature, interface, and ownership records (including unchanged records used for acceptance or attribution) and inspect `state.warnings`; report any unchanged contract explicitly.
5. If the required MCP read or write fails, stop before dependent code edits and report the blocker. Never bypass MCP by editing the backing project JSON directly.

## Boundaries

- Planning-only and read-only requests stop before implementation.
- Main/Sub Agents use `target=main`; Demo Agent uses `target=demo` on every MCP call and stays within Demo records and `.Demo/` source.
- This Skill routes the work and contract gate; the responsible implementation Skill performs code changes and verification.
- Alpha tags have no compatibility promise; use `version_history` when a task touches versioned data or old tags, and do not add adapters unless the user asks.
