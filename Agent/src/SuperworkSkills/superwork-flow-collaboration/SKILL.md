---
name: superwork-flow-collaboration
description: Coordinates an explicitly requested multi-agent Superwork task from bounded delegation through waiting, independent review, integration, and verification. Use when the user asks to work with Cursor Agent or another agent.
---

# Agent Collaboration Flow

1. Load `superwork-action-agent-coordination` and identify the overall outcome, shared workspace state, and tasks that can be separated without competing edits.
2. Keep the primary agent responsible for scope, Plan, architecture decisions, integration, and acceptance. Give each collaborator a bounded deliverable, relevant context, and explicit files or interfaces to avoid.
3. Wait for requested work to finish when the user expects an ongoing coordinated task. Read the collaborator's actual result; do not treat a handoff or summary as proof.
4. Independently inspect changed files, test evidence, and project records. Resolve conflicts while preserving pre-existing user changes.
5. Integrate the work, run applicable verification, reconcile the Plan, and report each collaborator's contribution and the primary agent's checks.
