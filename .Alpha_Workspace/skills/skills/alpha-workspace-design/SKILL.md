---
name: alpha-workspace-design
description: Structure or extend an Alpha Workspace-managed project from confirmed requirements by defining Environments, Domains, Aspects, Features, interfaces, and source ownership through MCP. Use when planning a new project or changing its documented architecture.
---

# Alpha Workspace Design

## Interface

**Name:** `alpha-workspace-design`

**Input:** Target project identifier, confirmed product requirements and constraints, and any existing project context returned by `alpha-workspace-context`.

**Output:** An Alpha Workspace structure and content written through MCP: Environment overview fields, Domain responsibilities, Aspect units, Feature Groups/Features, interface contracts, and source ownership where real paths already exist. Report unresolved decisions and MCP warnings.

## Alpha Workspace model

Use `alpha-workspace-context` as the reusable model reference. It defines the Project → Environment → Domain → Aspect → Feature Group → Feature hierarchy, the separate Domain Interface and Aspect implementation relationship, the JSON field meanings, and loose source ownership. This Skill must be usable against any selected target project without reading the host repository's README, project overview, or implementation.

## Workflow

1. Use `alpha-workspace-context` to learn the model and inspect the selected target project. Use only the project identifier selected by the user or task configuration; do not infer the target from this Skill's host repository. If no target is selected, clarify before reading or writing.
2. Translate confirmed requirements into the hierarchy: Project → Environment → Domain → Aspect → Feature Group → Feature. Keep each item's responsibility at its own level.
3. Define external or agent-callable behavior as Domain Interfaces. For each interface, document purpose, inputs, outputs, and errors/warnings; link its implementing Aspect with the exact `implementedInterfaces` signature.
4. Create or update records only through the selected project's Alpha Workspace MCP. Do not edit its backing JSON directly. Do not invent source ownership for files that do not exist.
5. After each logical change, read the affected records back and inspect the returned project state. Report missing decisions and warnings without presenting them as successful implementation.

The Skill documents a target project; it does not create a repository or runtime directory that the selected MCP does not manage.
