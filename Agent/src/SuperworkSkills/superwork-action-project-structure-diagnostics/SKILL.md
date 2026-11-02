---
name: superwork-action-project-structure-diagnostics
description: Inspects project hierarchy, document diagnostics, source ownership, and registered test coverage. Use to locate structural Superwork issues before semantic review.
---

# Project Structure Diagnostics Action

## Inputs

The project key and requested diagnostic scope.

## Procedure

1. Read the full project map and diagnostics through MCP; use scoped reads only when the request is explicitly limited.
2. Check diagnostic severity, affected entity/path, and the validator's stated reason. Inspect the corresponding record and source when interpretation matters.
3. Report missing or duplicate entities, invalid parent references, graph bindings, source directories, and test target references with exact IDs.
4. Keep static structure findings separate from semantic questions that require following source behavior and callers.

## Output

Return error/warning counts, categorized findings with record IDs and file paths, inspected scope, and semantic follow-up still needed.
