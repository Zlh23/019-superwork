---
name: alpha-workspace-reference
description: Research and validate an external implementation, library, or design reference when a project decision depends on adopting or adapting it.
---

# Alpha Workspace Reference

## Interface

**Name:** `alpha-workspace-reference`

**Input:** Selected host project and explicit `target`, confirmed requirement or Feature candidate, the technical question to resolve, and any user-selected reference or source restrictions.

**Output:** A compact reference brief with source links, verified capabilities and constraints, relevance to the requirement, reproduction or inspection evidence where practical, and an adopt/adapt/reject recommendation with remaining uncertainty.

## Workflow

1. Use `alpha-workspace-context` to retrieve only the affected project's Features, interfaces, Environment constraints, and current warnings through MCP. Pass the selected `project` and `target` explicitly on every call; do not rely on tool defaults or read the host repository's README to infer them.
2. State the exact decision the research must resolve and the criteria derived from the confirmed intent. Search only when a reference question can change that decision; use primary sources for technical claims and current sources when details may have changed.
3. Inspect the smallest sufficient set of authoritative sources. Separate what the source explicitly documents from inference. Reproduce a relevant behavior with a minimal experiment when that would materially reduce uncertainty.
4. Compare the reference with the target project's Feature and constraints. Identify what can be adopted, what requires adaptation, dependencies or costs, and incompatibilities.
   - Treat `isFuture=true` Features as placeholders, not current requirements. Do not treat their absence as a defect unless the user explicitly activates them and the MCP record is updated/read back.
5. Return the evidence and recommendation to the user or project owner. Do not silently choose a reference when the choice is material.
6. After an adoption decision, pass the accepted behavior to `alpha-workspace-design` so the selected project's Feature and supporting interface contracts are recorded through MCP before implementation.

## Boundaries

- Research does not itself change the target project's Features, code, dependencies, or configuration.
- Do not present a search result or marketing claim as verified behavior.
- If evidence is insufficient, say exactly what remains unverified instead of extending the search without a decision-focused reason.
- Sub Agent owns only routed Main work with `target=main`. Main routes Demo requests to Demo Agent, who uses `target=demo` before reading or changing Demo documents or `.Demo/` source.
- Alpha versions do not promise data or tag compatibility. Do not add compatibility adapters as a presumed requirement; use the selected project's `version_history` MCP entry for version-specific guidance.
