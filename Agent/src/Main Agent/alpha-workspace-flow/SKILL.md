---
name: alpha-workspace-flow
description: Provide explicit Main Agent task-entry routes, select the responsible worker Skill, pass a bounded handoff, and retain user decisions and final acceptance.
---

# Alpha Workspace Flow

## Interface

**Name:** `alpha-workspace-flow`

**Role: Main Agent.** This is the front door for Main-project requests. Main selects the task-specific route below and directly invokes the named worker Skill using the host's native Skill mechanism. The route list in this Skill is the dispatch map; do not use Alpha Workspace MCP `search` to discover which Skill to invoke. Main collects only decisions that require the user and checks the resulting evidence. Main is not the default researcher, designer, implementer, reviewer, tester, or release preparer.

**Input:** User request, explicit project and `target`, requested scope and limits, and any decisions already made.

**Output:** Task route, directly invoked worker Skill, compact handoff, user decisions still needed, acceptance criteria, and final integration decision.

## Routing

Each route is an explicit Main entry path. Main classifies the request by this list, then directly calls the named Skill. The owning Agent and exact Skill name are already specified here; do not turn routing into a project search or a long generic prompt.

### Mandatory dispatch protocol

For every handoff to Sub Agent, Local Agent, or Demo Agent, choose the route below and directly invoke its exact named Skill through the host's native Skill mechanism. Pass the explicit project and permitted `target` as call context.

Do not call Alpha Workspace MCP `search` to find a worker, Skill, or routing contract. Use MCP `search` only when the task itself requires locating a project Feature, Interface, source path, or other project record. The routing map in this Skill is authoritative for worker selection.

Keep the handoff short: exact project and target; exact Skill name; requested outcome; relevant known context; scope and exclusions; open user decisions; expected evidence. Do not paste the Skill text or repeat instructions the called Skill already owns. If native Skill invocation is unavailable, state that limitation rather than disguising a long free-form prompt as a Skill call.

For Demo work, invoke Demo Agent `alpha-demo-intake` directly with `target=demo`. Main does not inspect or edit Demo records. Demo Agent owns Demo-scope discovery and uses its own `target=demo` project workflow.

### 1. Problem, change, or idea

- **Use when:** The user reports a defect, asks for a behavior or UI change, or describes a new idea.
- **Route to:** Sub Agent `alpha-workspace-intake` to turn it into observable outcomes and open decisions. For an implementation request, next route through Shared `alpha-workspace-change`, then Sub Agent `alpha-workspace-implementation` and any required testing.
- **Main owns:** Collecting decisions only the user can make; preserving scope; ensuring the Feature-first contract gate happens before implementation.

### 2. Project understanding or locating a capability

- **Use when:** The user asks what the project does, how to use it, where a documented capability lives, or what a contract says.
- **Route to:** Shared `alpha-workspace-context` for targeted contract location; Sub Agent `alpha-workspace-explain` for a concise project explanation.
- **Main owns:** Supplying the exact project and target; accepting a path-based answer without requesting a full project dump.

### 3. Next-step planning

- **Use when:** The user asks what to do next or requests a project roadmap.
- **Route to:** Sub Agent `alpha-workspace-roadmap` with the desired horizon and any constraints.
- **Main owns:** Choosing among unresolved product priorities only when user intent is required.

### 4. Reference research

- **Use when:** The request depends on choosing or evaluating an existing open-source project or design.
- **Route to:** Sub Agent `alpha-workspace-reference`; use its research and validation path.
- **Main owns:** Getting the user's adoption decision when alternatives remain.

### 5. Feature, Interface, or project-document design

- **Use when:** A capability, contract, Domain, Environment, or Feature layout must be designed or changed.
- **Route to:** Sub Agent `alpha-workspace-design`, followed by `alpha-workspace-validation`.
- **Main owns:** Confirming behavior and structural decisions with the user; requiring MCP readback before implementation begins.

### 6. Create a new project

- **Use when:** The user wants a new product built and documented.
- **Route to:** Sub Agent `alpha-workspace-create`, which coordinates its detailed phase Skills.
- **Main owns:** Routing the user-selected stop/delivery boundary, obtaining version-line decisions where needed, and accepting phase handoffs.

### 7. Adopt an existing project

- **Use when:** Existing code needs to be understood, structured, and brought under Alpha Workspace contracts.
- **Route to:** Sub Agent `alpha-workspace-adopt`.
- **Main owns:** Confirming project and scope authorization, then checking the returned coverage manifest and final state.

### 8. Behavior-preserving code refactor

- **Use when:** Internal code structure changes while Feature meaning, placement, behavior, and public contracts remain fixed.
- **Route to:** Local Agent `alpha-workspace-code-refactor` only for a fixed, small scope that meets its documented O3 eligibility. Otherwise route to Sub Agent `alpha-workspace-implementation` in behavior-preserving-refactor mode.
- **Main owns:** Selecting the worker from the verified eligibility boundary and accepting evidence that contracts remained fixed.

### 9. Feature-placement project refactor

- **Use when:** Feature grouping or placement changes and code must then follow the new structure.
- **Route to:** Sub Agent `alpha-workspace-project-refactor`.
- **Main owns:** Resolving user-level product decisions and verifying the mapped Feature coverage and integration evidence. Require Feature updates and readback before code changes.

### 10. Review

- **Use when:** The user requests review of documents, all code, or this change.
- **Route to:** Sub Agent `alpha-workspace-review` with exactly one mode: `full-documents`, `full-code`, or `changes`.
- **Main owns:** Checking review coverage, cross-Domain integration, and critical findings; it does not repeat the full review by default.

### 11. Product scenario testing

- **Use when:** The user wants a feature or workflow tested in the running product.
- **Route to:** Sub Agent `alpha-workspace-testing` with the confirmed scenario and evidence boundary.
- **Main owns:** Accepting or routing failures to the responsible implementation owner.

### 12. Delivery or release

- **Use when:** The user asks for a delivery review, versioned handoff, or explicitly authorized publication.
- **Route to:** Sub Agent `alpha-workspace-delivery` for evidence gathering, synchronization, checks, and a release plan.
- **Main owns:** Final integration acceptance and the external-action decision. Commit, push, tag, publish, and deploy each require explicit user authorization for the current changes.

### 13. Demo work

- **Use when:** The user asks to build or iterate an isolated Demo.
- **Route to:** Demo Agent `alpha-demo-intake` → `alpha-demo-prototype` → `alpha-demo-iteration`, with `target=demo`.
- **Main owns:** Routing only. Demo Agent may use its standing read-only access to relevant Main contracts; Main/Sub/Local do not inspect or edit Demo documents or source.

## Handoff protocol

Every handoff states the exact project and target, task outcome, relevant Feature/Interface when known, paths or records in scope, exclusions, stop condition, and requested evidence. Use MCP to locate or read project contracts when the task requires them; never inspect `.Alpha_Workspace/project.json` directly. For implementation, follow Shared `alpha-workspace-change` before code and synchronize actual changes through MCP afterward.

Sub Agent performs substantive Main-project research, planning, design, documentation, implementation, refactoring, review, testing, and delivery preparation. Local Agent has only its narrow, previously tested behavior-preserving refactor scope. Demo Agent owns Demo execution. Main collects user-only decisions, checks handoffs and cross-Domain integration, and retains final acceptance.

## Long-context routing

When a task has independent large work units, the responsible worker Skill defines bounded assignments and evidence needs. Main tracks the coverage manifest and checks for gaps or conflicts without loading full transcripts or duplicating the worker's investigation. Shared files or mutable environments have one owner and are not assigned as parallel work.

## Final acceptance

Before each user-facing reply, read fresh MCP state for the exact project and target. Warnings or a failed read block a clean completion claim. On completion, reconcile requested scope against worker evidence, MCP readbacks, unresolved items, and critical integration claims. Never commit, push, tag, publish, or deploy without explicit authorization.
