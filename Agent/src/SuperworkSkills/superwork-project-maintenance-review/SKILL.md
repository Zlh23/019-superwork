---
name: superwork-project-maintenance-review
description: Use when reviewing or maintaining a project managed by 019 Superwork, especially when checking whether source code, Domain documents, Interfaces, Features, and project or Environment diagrams still agree.
---

# Superwork Project Maintenance Review

Use this review when code has changed, a project graph looks suspicious, diagnostics seem incomplete, or someone asks whether the Superwork documents accurately describe the running project. The purpose is to find semantic mismatches that schema validation cannot establish by itself.

Superwork documents describe intended ownership and contracts. Source code establishes what actually runs. Review both; neither a clean warning panel nor a plausible-looking diagram proves that they agree.

## Review workflow

### 1. Load the whole project context

1. Find the project directory key with `list_projects`; use the directory key, not its display name.
2. Read the compact index with `read_project_map`. Record its errors, warnings, entity IDs, graph bindings, and revisions as initial evidence, not as the entire review.
3. Read relevant descriptions and contracts with `read_entity`; avoid loading unrelated entities. The map and entity results provide the revisions needed to patch documents later.
4. Locate source through each Domain's declared Environment source directory, `<Environment>/src/<Domain>/`. Follow imports, routes, callbacks, event handlers, and callers far enough to identify the real behavior and direction of each interaction.

### 2. Check source ownership and Feature coverage

For each changed or relevant source area:

- Confirm that its owning Domain matches the actual responsibility, not just the nearest folder name.
- In Core, keep module boundaries explicit: ProjectData owns discovery, document/source reads and writes, project state, and MCP; ProjectExplorer owns graph and document presentation; WorkspaceLayout composes the UI and owns focus navigation/layout. Shared UI primitives and data contract types are implementation support, not separate Interfaces.
- Check for meaningful user-visible behavior, state transitions, validation rules, persistence, error handling, and lifecycle behavior that have no matching Feature section.
- Check whether a documented Feature still exists and describes current behavior. Flag stale or overly broad Features and source behavior described only as a vague title.
- Treat helper functions, implementation steps, and same-Domain self-calls as Feature details. Do not create an Interface for a function merely because it has a name or a TypeScript type.
- Report source files that cannot be assigned to a Domain and documented responsibilities with no implementation evidence.

Feature coverage is semantic: do not infer that every file or function requires a separate Feature. Split Features when they describe distinct behavior or constraints that an Agent needs to understand independently.

### 3. Reconcile every Interface with implementation and callers

For each Domain Interface, identify all of the following in source:

1. **Definition/owner:** the Domain that owns and implements the contract or behavior.
2. **Invocation point:** the actual route, method call, callback invocation, event subscription, or other call site.
3. **Caller:** the Domain or external Environment that initiates that invocation.
4. **Contract:** the real inputs, outputs, errors, side effects, and important constraints.

Then verify that the Interface document has one accurate title and a subtitle matching the real method or route, and that its input, output, and description explain the behavior rather than using placeholder or pseudo-contract text. Examples should be plausible instances of the implementation's actual contract.

For callback props, do not confuse the location of the prop type with the behavior owner. The caller registers and implements the callback; the receiving component invokes it. Follow it through parent and child. Keep related components exposed across the same Domain boundary together as an aggregate Interface, with one operation row per component/API and accurate descriptions, inputs, outputs, and examples. When callbacks belong to this Interface, record them in its operation contract and set its project graph binding `bidirectional: true`; do not add a separate `callbackRelations` link for the same collaboration.

Treat externality as relative to the Environment boundary. When an Interface is consumed by a Domain in another internal Environment, keep that actual Domain as caller; do not replace it with a project-external actor. The definition remains on its owning Domain document, while the Environment graph shows the communication tag outside the defining Environment frame and omits the Interface from that Domain's internal graph nodes. Use `projectGraph.externalEnvironments` only for callers outside the project.

Flag both directions of mismatch:

- **Undocumented boundary:** code exposes or invokes a real cross-Domain or external contract that has no matching Domain Interface and project graph entry.
- **Phantom/stale boundary:** a documented Interface, caller, route, method, or graph edge has no matching implementation or invocation.

### 4. Verify graph relationships and cycles

- The project graph must identify each real Interface by its stable Interface ID, its defining Domain, and every actual caller. Each declared Domain Interface must be represented; the graph must not invent callers or Interfaces.
- A caller that is another Domain creates a cross-Domain relationship. A caller outside the project belongs in `projectGraph.externalEnvironments`; do not create a fake internal Domain for a person, Agent, browser, or other external actor.
- A same-Domain implementation detail or self-call belongs in Feature documentation and is not a graph Interface.
- Compare graph declarations with actual invocation sites. Do not infer call direction from a diagram's arrowhead or node position; use the caller and definition records, then confirm the renderer's visual convention separately.
- If caller-to-definition relationships form a cycle, list the exact Interfaces that make the cycle and trace each edge to source. A cycle is justified only when both directions are real cross-Domain contracts. A bidirectional arrow on a callback-bearing component Interface means the caller registers a callback that the component invokes; it does not by itself prove reciprocal Interface calls. State notifications, return values, or two sides of one request/response likewise do not prove reverse dependencies. Do not remove a cycle mechanically if the source proves mutual calls; explain the coupling and recommend a boundary change only when warranted.

### 5. Compare diagnostics with the semantic review

Use server errors and warnings to find broken IDs, missing definitions/callers, invalid paths, malformed contracts, missing Feature coverage, and other mechanically detectable problems. Then perform the source-to-document checks above even when diagnostics return zero items: the validator cannot reliably decide whether a documented Feature explains behavior, whether a callback is assigned to the right owner, or whether a graph cycle reflects a real dependency.

Classify each finding as one of:

- **Error:** the documented contract or graph is false/incomplete enough to mislead implementation or use.
- **Warning:** likely drift or missing explanation; runtime behavior may continue.
- **No issue:** source and documents agree, with the relevant evidence recorded.

For every finding, include the document/Interface/Feature involved, the source file and symbol or call site that proves it, why static diagnostics did not catch it (when applicable), and a concrete correction. Separate confirmed facts from architectural recommendations.

## Updating the project after review

- Make code changes in the owning Environment/Domain source directory. Update Superwork documents when behavior, ownership, contracts, callers, or graph relationships change.
- Use the local Streamable HTTP MCP at `http://127.0.0.1:9664/api/mcp` for `.Superwork` document reads and writes. Read the latest entity/map revision first and pass all affected document revisions to `apply_project_patch`; include related Interface and graph changes in one patch.
- The MCP updates `.Superwork` documents, including atomic Domain creation/removal when Environment membership and the project graph change together. It does not create or edit this Skill or source files; edit those in the repository.
- After a document update, read the compact project map again. Resolve new errors and warnings, then repeat the semantic source-to-document check for the changed relationships.
- Do not claim the project is fully aligned solely because the write succeeded or the warning count is zero. Summarize changed documents, source evidence, remaining confirmed findings, and verification performed.

## Review report format

Present findings first, ordered by severity. For each finding, state:

`[Error|Warning] short issue — document/graph record — source evidence — why it matters — correction`

Finish with a short coverage summary: Domains and source areas inspected, Interface/Feature/graph consistency, diagnostic result, and any areas not inspected. Do not leave unresolved placeholders in updated documents; ask the user in chat when a product decision is genuinely required.
