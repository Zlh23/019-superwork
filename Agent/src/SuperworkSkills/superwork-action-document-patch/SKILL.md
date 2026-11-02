---
name: superwork-action-document-patch
description: Reads and updates Superwork Roadmap, Plan, and entity records through the connected project MCP. Use when recording a project decision, task, acceptance evidence, or source/document change.
---

# Superwork Document Patch Action

## Inputs

The project key, stable record IDs, intended field changes, and evidence available.

## Procedure

1. Discover the current MCP tool schemas. Read the target Roadmap, Plan, or entity before patching.
2. Put durable project outcomes in Roadmap and version-scoped work, acceptance criteria, related documents, and test targets in the current Plan.
3. Apply the smallest focused patch through the Roadmap patch tool or project document patch tool. Never edit `.Superwork` files directly.
4. Re-read the changed record when later work depends on it, and inspect returned diagnostics.
5. Record only observed evidence. Update status only after comparing implementation and verification with the acceptance criteria.

## Output

Report changed record IDs/paths, resulting status, diagnostics, and the evidence entered. If MCP is unavailable, preserve the intended change in conversation and report the blocker without bypassing MCP.
