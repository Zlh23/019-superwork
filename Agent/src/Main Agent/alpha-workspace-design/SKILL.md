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
2. Interpret the user's symptoms, wishes, and goals as product intent. Resolve the intended observable outcome and boundaries; ask about material ambiguity instead of guessing implementation details.
3. Read the current Feature Groups and Features in the affected Aspects. Write an explicit Feature delta first: add a Feature for a new capability, update the existing Feature for changed behavior, or remove an obsolete Feature when the capability is intentionally removed. Summaries state the capability clearly; descriptions record behavior, boundaries, and relevant cases.
4. If required parent records do not exist, define only the minimum Project/Environment/Domain/Aspect structure needed to place the Feature. During this design phase, keep supporting structure subordinate to the Feature contract.
5. Create or update the Feature records through the selected project's MCP, then read them back and inspect `state.warnings`. Do not start code implementation until the intended Feature delta is present and confirmed in the target project's MCP. If MCP is unavailable or the write/read-back fails, stop and report the blocker.
6. Define external or agent-callable behavior as Domain Interfaces. For each interface, document purpose, inputs, outputs, and errors/warnings; link its implementing Aspect with the exact `implementedInterfaces` signature.
7. Audit planned code dependencies that cross Domain boundaries. Every callable or shared data contract consumed by another Domain must be recorded as an interface in its provider Domain and linked to the Aspect that implements it. Keep same-Domain helpers private; do not expose functions merely because they are exported from a file.
8. Create or update remaining records only through the selected project's Alpha Workspace MCP. Do not edit its backing JSON directly. Do not invent source ownership for files that do not exist.
9. Read all affected records back and inspect the returned project state. Report missing decisions and warnings without presenting them as successful implementation.

The Skill documents a target project; it does not create a repository or runtime directory that the selected MCP does not manage.

## Demo Boundary

Main Agent designs only `target=main`. Route Demo requests to Demo Agent, who uses `target=demo` before reading or changing Demo documents or `.Demo/` source.
