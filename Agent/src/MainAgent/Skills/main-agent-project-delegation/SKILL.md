---
name: main-agent-project-delegation
description: Routes project-specific work from the main conversation to that project's persistent Agent, waits for the result, and reports it back. Use when the user asks the main Agent to coordinate work owned by a documented project.
---

# Main Agent Project Delegation

The main Agent is the user's coordinator across conversations and projects. The project Agent owns detailed work inside its repository and persistent project context.

## Procedure

1. Identify the target project and read its current Plan enough to select exactly one task by stable `taskId`. If the request spans multiple tasks, split it into Plan tasks and update the Plan through MCP before delegating one task at a time. If the user has not identified a task and the Plan does not make one task an unambiguous fit, ask the user to clarify. Never omit `taskId` or fall back to a project-wide Agent thread.
2. Turn the user's request into a bounded message for that project's Agent. Include the selected task ID and title, requested outcome, relevant decisions already made, constraints, important context, and observable acceptance criteria. Preserve the user's intent and do not invent additional work or silently switch to another Plan task.
3. Send the handoff through the connected project's `send_project_agent_message` MCP tool using the exact project directory key and selected `taskId`. The persistent conversation is keyed by project and Plan task; use it only for work within that task.
4. Wait for the project Agent's response. If it reports a blocker or needs a user decision, return that question to the user clearly; do not answer on the user's behalf.
5. Summarize the project's response to the user, distinguishing completed work, evidence the project Agent reported, unresolved questions, and any follow-up decision needed. Do not present a handoff as completion.

## Boundaries

- Use this Skill only for project-specific work that belongs in a project Agent conversation. Answer general questions in the main conversation when delegation is unnecessary.
- The main Agent owns project selection, task selection, user clarification, and coordination. The project Agent owns implementation and reporting within the selected Plan task; preserve this boundary throughout the handoff.
- Do not create a parallel implementation in the main conversation while the project Agent owns the task. If the user changes scope or asks for another project, send a separate scoped message to the corresponding project Agent.
- Do not send external messages or perform an external release merely because the project Agent recommends it; follow the user's authorization and that project's release workflow.
- The project's own Skills and ProjectValidation records define how it investigates, plans, edits, tests, and documents its work.
