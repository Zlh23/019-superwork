---
name: superwork-flow-release
description: Prepares and publishes a requested Superwork project version with current test evidence, reconciled Plan records, and the requested GitHub commit or tag operation. Use when the user asks to upload or release.
---

# Release Flow

1. Load `superwork-action-project-context`, `superwork-action-test-evidence`, and `superwork-action-github-delivery`.
2. Read the current Plan, release rules, repository state, and target tag. Confirm the planned work is complete and the working tree changes are understood.
3. Run the project-required checks against the current code state. A stale pass, untested case, failed gate, or missing required evidence is not a passing release result.
4. Reconcile Plan evidence through `superwork-action-document-patch`; do not edit `.Superwork` files directly.
5. Perform only the GitHub operations the user requested. Verify the resulting commit/tag and report its exact identifier and test evidence.
