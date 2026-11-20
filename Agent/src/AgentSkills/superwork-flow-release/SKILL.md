---
name: superwork-flow-release
description: Prepares a requested Superwork project version for publication, then publishes only after the user explicitly confirms the completed preparation. Use when the user asks to upload or release.
---

# Release Flow

1. Load `superwork-action-project-context`, `superwork-action-test-evidence`, and `superwork-action-github-delivery`.
2. Read the current Plan, latest published Tag, repository state, and candidate Tag. The current Plan names the next candidate, while Git Tags identify published versions.
3. Complete and deliver Plan tasks individually: synchronize the changed project records through MCP, inspect diagnostics, then make and push one ordinary commit for that completed task. Task commits never create Tags.
4. Treat an initial request to upload/release as authorization to **prepare** the release, not to publish it. Preparation covers all pre-publication work and stops immediately before pushing the GitHub Tag.
5. Before release, compare changed source, configuration, and Skill files with their Project, Environment, Domain, Data, Feature, and Interface records. Update each affected record through MCP and inspect diagnostics. If later changes alter source, repeat the sync.
6. Run project-required release checks against the final code and synchronized documents. Reconcile the current Plan with observed evidence through MCP; never edit `.Superwork` files directly.
7. Report **“上传准备已就绪”** with candidate Tag and commit, synchronized records, checks, evidence, and blockers. Wait for the user to review and explicitly confirm; do not create a Tag before that confirmation.
8. After explicit confirmation, create and push the Tag to the prepared commit and verify the result. Then update the active Plan through MCP: default Alpha minor version increments (for example, `alpha-2.5` to `alpha-2.6`); remove completed tasks while retaining unfinished tasks and milestones. A user-specified custom Tag applies to that release but does not replace the Alpha default sequence. An explicit major-version advance clears active previous milestones and tasks; published Tag snapshots preserve history.

An initial “上传这个版本” request is not confirmation for the publication phase. A preparation response must state that no Tag was published and publication is awaiting confirmation.
