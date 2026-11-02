---
name: superwork-action-relationship-trace
description: Traces a documented Data, Feature, or Interface through its source definition, callers, data flow, and project graph. Use when reviewing ownership, cross-Domain calls, callbacks, diagrams, or source/document alignment.
---

# Relationship Trace Action

## Inputs

An entity, behavior, suspected dependency, or review scope.

## Procedure

1. Read the owning Domain, Data, Feature, Interface, and relevant graph binding through MCP.
2. Search the source for the declared operation, implementation, imports, invocation sites, callback registration/invocation, inputs, outputs, and side effects.
3. Follow the complete interaction to its caller and compare it with the Interface definition and graph direction. Distinguish runtime calls from type-only imports and same-Domain implementation details.
4. Check for real calls without a contract, declared contracts without callers, wrong ownership, duplicate or reverse edges, and cycles. Use the project's documented rules to decide which are defects.

## Output

Provide a concise trace: definition → caller → data/result, the corresponding records/graph edge, evidence locations, and any mismatch. Do not infer a call solely from a type or component prop.
