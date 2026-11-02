---
name: superwork-flow-maintenance-review
description: Audits a Superwork project's semantic alignment between records, source, callers, interfaces, diagrams, and test evidence. Use when the user asks what is wrong, requests a project or relationship review, or suspects documentation drift.
---

# Project Maintenance and Relationship Review

1. Load `superwork-action-project-context`; establish the requested scope and inspect the full project map when the user asks for a whole-project review.
2. Read ProjectValidation's `project-validation-rules`. Use its criteria rather than copying project policy into this Skill.
3. Use `superwork-action-project-structure-diagnostics` for structural findings and `superwork-action-relationship-trace` to compare records with actual definitions and callers.
4. Use `superwork-action-test-evidence` to inspect test targets and current evidence. Separate current evidence from historical passes and from manual semantic checks.
5. Compare findings with Core diagnostics. A clean diagnostic result does not close semantic questions.
6. Report prioritized findings with severity, record location, source/call site, impact, and a concrete correction. State inspected scope and anything not inspected.

Review is read-only unless the user asks to fix findings. If asked to fix them, continue with `superwork-flow-implementation` and keep the review evidence available for acceptance.
