---
name: superwork-project-workflow
description: Use when changing code or project documents in a repository with a .Superwork directory. Covers the planning sequence, source-of-truth boundaries, document updates, and verification.
---

# Superwork Project Workflow

Use this workflow to keep project intent, documented behavior, and implementation aligned. Project-specific requirements are defined in the project's `ProjectValidation` Domain, Feature `project-validation-rules`; consult that Feature instead of copying its rules into this Skill or restating them in unrelated project records.

## Choose the right source of truth

- **Skills** describe reusable Agent work methods: how to plan, inspect, implement, or review.
- **ProjectValidation → `project-validation-rules`** is the authority for this project's enforceable directory, relationship, test, and release requirements. Apply those requirements; do not duplicate their prose in Skills or other Features.
- **Project, Environment, Domain, Data, Feature, and Interface records** describe this project's goals, ownership, stable information, behavior, and real contracts. Record project facts and implementation behavior, not instructions to the Agent about how to perform routine work.
- **Test definitions and run records** describe the test target, expected result, and evidence for a concrete run. Keep general test policy in ProjectValidation rather than repeating it in each test description.

When a rule needs to change, update its canonical ProjectValidation record and implementation/validator as appropriate. Update this Skill only when the reusable Agent workflow itself changes.

## Plan before implementation

1. Read the project map and the relevant entities. Inspect the source that currently implements the behavior; documents express intent but do not prove runtime behavior.
2. Reconcile the project Roadmap when the request changes the durable project purpose or long-term outcomes.
3. Update the current Plan before changing Features or source. Make the deliverable and acceptance criteria concrete and link relevant existing test scopes.
4. Align the affected Feature, Interface, Data, or test definitions with the planned work. Keep descriptions focused on the behavior or facts their record owns.
5. Implement and gather evidence appropriate to the changed behavior. Do not mark planned work complete based only on document edits or intent.
6. Revisit the same Plan, compare actual results with its acceptance criteria, record concise evidence, and close only work that is supported by evidence.

## Read and describe the project accurately

Use `read_project_map` for hierarchy and diagnostics, `read_entity` for an authoritative record, and `search_project` as a navigation aid. Search results do not prove completeness. Read source files and callers when documenting runtime behavior or an architectural relationship.

Use the document hierarchy as intended: Project, Environment, Domain, Data, Feature, and Interface each describe different scopes. A Feature records cohesive behavior; Data records stable information owned by a Domain; an Interface records a real contract across a Domain or Environment boundary. Do not create records merely to mirror files, helpers, or types. Follow `project-validation-rules` for this repository's exact rules on source ownership, callers, graph bindings, operations, testing, and release gates.

## Update documents through the project MCP

For 019 Superwork, use the local Streamable HTTP MCP endpoint at `http://127.0.0.1:9664/api/mcp`. Discover current tool schemas instead of relying on a copied tool list. Read the relevant records first and submit focused changes by stable ID. Use the Roadmap patch tool for Roadmap and Plan edits; use the project document patch tool for entity records. Keep source edits in source files, never in Superwork documents.

Submit related changes together when possible. Re-read only when a later action needs updated context; use returned diagnostics to detect structural problems. If MCP is unavailable, do not bypass it by editing `.Superwork` JSON directly.

## Verify and report

Choose checks that match the changed behavior and the authoritative ProjectValidation requirements. Distinguish executed test evidence, static diagnostics, and semantic review findings. Record results in the project's designated test/run records; do not copy raw test output into Features or Plan prose. Report what changed, the evidence gathered, and any unresolved failure plainly.
