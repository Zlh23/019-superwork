---
name: alpha-workspace-design
description: Design or extend the structure, Features, and contracts of a selected Alpha Workspace project; use alpha-workspace-create for end-to-end new-product orchestration.
---

# Alpha Workspace Design

## Interface

**Name:** `alpha-workspace-design`

**Input:** Target project identifier, confirmed product requirements and constraints, and existing project context returned by `alpha-workspace-context`.

**Output:** Alpha Workspace records written through MCP: Environment overview fields, Domain responsibilities, Aspect units, Feature Groups/Features, interface contracts, and source ownership for paths that already exist. Report unresolved decisions and MCP warnings.

## Workflow

1. Use `alpha-workspace-context` to learn the model and inspect the selected target. Use the host `project` and explicit `target` selected by the user or task configuration; never rely on a tool default. If either is missing, clarify before reading or writing.
2. Interpret the confirmed intent as observable product behavior. Resolve material boundaries before designing records.
3. Read affected Feature Groups and Features. Write an explicit Feature delta first: add, update, or remove the relevant capability. Keep supporting structure subordinate to this contract.
   - Set `isFuture=true` only when the user explicitly describes a capability as a future placeholder; otherwise use the current default (`false`). Do not infer future status from uncertainty or implementation order.
4. Define only the minimum missing Environment/Domain/Aspect structure needed to place the Feature. For a blank starting project, coordinate the end-to-end lifecycle through `alpha-workspace-create`; this Skill remains responsible only for the design phase.
5. Create or update records through the selected project's MCP, read them back, and inspect `state.warnings`. Do not start dependent implementation until the intended Feature delta is confirmed. If MCP read/write fails, stop and report the blocker.
6. Define each external or agent-callable behavior as a Domain Interface with purpose, inputs, outputs, and errors/warnings; link the implementing Aspect with the exact `implementedInterfaces` signature.
7. Record cross-Domain callable/shared-data contracts at the provider Domain and link their implementing Aspect. Keep same-Domain helpers private; do not expose functions merely because they are exported from a file.
8. Add source ownership only for paths that exist. Never invent ownership for planned or missing files.
   - For each source file, record its SHA-256 and a complete set of positive, closed, non-overlapping line ranges. Every line must be directly claimed by a Feature or Interface; Aspect only aggregates. Before changing an existing hash, inspect the changed lines and update the complete claim set through MCP.
   - Alpha has no compatibility obligation. If an old Alpha tag cannot be read under the live schema, mark it unsupported rather than adding an adapter.
9. Return affected paths, Feature delta, warnings, and unresolved decisions to the caller.

## Boundaries

- This Skill designs Alpha Workspace documentation; it does not create a repository or runtime directory that the selected MCP does not manage.
- Never edit backing project JSON directly.
- Do not make `isFuture=true` Features current requirements or implementation scope unless the user explicitly activates them and the MCP record is updated/read back.
- Sub Agent designs only routed `target=main` work. Main routes Demo requests to Demo Agent using `target=demo`; do not read or change Demo documents or `.Demo/` source.
