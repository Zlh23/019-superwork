---
name: alpha-workspace-validation
description: Validate Alpha Workspace project documentation, Feature contracts, interface ownership, Environment fields, and source ownership before implementation or delivery.
---

# Alpha Workspace Validation

## Interface

**Name:** `alpha-workspace-validation`

**Input:** Selected project identifier, the affected Environment/Domain/Aspect paths, and the stage being gated (design, implementation, or delivery).

**Output:** A readiness decision with concrete contract gaps, MCP warnings, records inspected, and the next action needed to proceed.

## Workflow

1. Read the target project's current state and the minimum affected records through Alpha Workspace MCP. Use the selected project identifier explicitly and follow the live tool schemas.
2. Check that each requested user-visible behavior has an accurate Feature delta and meaningful acceptance detail. Every Feature belongs to a non-empty Feature Group; no work history is stored as a Feature.
3. Check that Environment responsibilities and the three overview fields are understandable; Domain and Aspect ownership matches the task; Domain interfaces define purpose, inputs, outputs, and errors or warnings; implementing Aspects use exact interface signatures.
4. Check that source paths are real, project-relative paths and that every tracked source file is claimed by at least one existing Aspect. Check relevant Environment/Domain source-directory rules using MCP warnings and available source ownership results.
5. Audit cross-Domain imports and exports in the relevant code. For every callable or shared type consumed across a Domain boundary, verify that the provider Domain declares the contract and the implementing Aspect claims its exact signature. Check contract shape against the source (inputs, outputs, and errors); report missing, stale, duplicate, or wrongly owned entries. Same-Domain helpers and private implementation details do not need exposure.
6. Compare the MCP documents with supplied changed paths or diff. Do not read the entire project by default; expand only where dependencies require it.
7. Report each `state.warnings` item as a document warning with its path and impact. A warning does not by itself mean the MCP operation failed. Separately report failed MCP operations or invalid data as errors.
8. For the requested stage, state whether the records are sufficient to proceed. Do not edit documents in this Skill; route gaps to `alpha-workspace-design` or code/ownership synchronization to `alpha-workspace-refactor`.

## Boundaries

- Validation is read-only and does not certify code behavior; use `alpha-workspace-testing` for acceptance and `alpha-workspace-review` for independent implementation review.
- Do not invent Features, paths, ownership, or interface behavior to make a report appear complete.
- Main Agent validates only `target=main`. Route Demo requests to Demo Agent, who validates `target=demo` before reading or inspecting Demo documents or `.Demo/` source.
