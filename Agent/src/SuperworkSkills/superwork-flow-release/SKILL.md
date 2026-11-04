---
name: superwork-flow-release
description: Prepares a requested Superwork project version for publication, then publishes only after the user explicitly confirms the completed preparation. Use when the user asks to upload or release.
---

# Release Flow

1. Load `superwork-action-project-context`, `superwork-action-test-evidence`, and `superwork-action-github-delivery`.
2. Read the current Plan, release rules, repository state, and preassigned Tag. Confirm the planned work is complete and the working-tree changes are understood.
3. Treat an initial request to upload/release as authorization to **prepare** the release, not to publish it. Preparation covers all pre-publication work and stops immediately before pushing or publishing the GitHub Tag.
4. Before every upload, compare changed source, configuration, and Skill files with their Project, Environment, Domain, Data, Feature, and Interface records. Update every affected record through `superwork-action-document-patch` and MCP, reread the records, and inspect diagnostics. If tests or fixes change source afterward, repeat this documentation sync before the release is ready.
5. Run the project-required checks against the final code and synchronized documents. A stale pass, untested required case, failed gate, or missing required evidence is not a passing release result. Reconcile the current Plan with observed evidence through MCP; never edit `.Superwork` files directly.
6. Report **“上传准备已就绪”** with the candidate Tag and commit, synchronized document records, checks and evidence, and any remaining blockers. Stop before pushing/publishing the Tag and wait for the user to review and explicitly confirm.
7. Only after a subsequent user message explicitly confirms publication (for example, “可以上传” or “确定上传”), perform the requested GitHub publish/Tag operation. Verify the resulting commit and Tag and report their exact identifiers and evidence.

An initial “上传这个版本” request is not confirmation for the publication phase. A preparation response must state that no Tag was published and publication is awaiting confirmation.
