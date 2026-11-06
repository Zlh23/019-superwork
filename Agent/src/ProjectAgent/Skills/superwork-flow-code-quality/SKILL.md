---
name: superwork-flow-code-quality
description: Reviews a Superwork repository for correctness, maintainability, obsolete code, unclear ownership, and poor engineering practices. Use when the user asks for a code quality audit or cleanup recommendations.
---

# Code Quality Review Flow

1. Load `superwork-action-project-context` to inspect repository state, current Plan, directory shape, and existing changes.
2. Review the requested scope for correctness risks, duplication, unclear responsibilities, dead or obsolete code, dependency direction, error handling, test gaps, and avoidable complexity.
3. Use `superwork-action-relationship-trace` for cross-Domain runtime dependencies and `superwork-action-test-evidence` to assess coverage and freshness.
4. Report findings by severity with exact source locations, impact, and a concrete correction. Separate confirmed defects from improvement proposals.
5. Do not refactor during a review-only request. If the user requests resolution, plan the selected findings and continue with `superwork-flow-implementation`.
