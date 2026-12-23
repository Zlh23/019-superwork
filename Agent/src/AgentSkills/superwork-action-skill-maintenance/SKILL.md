---
name: superwork-action-skill-maintenance
description: Creates, reorganizes, and verifies external-Agent Skills under Agent/src/AgentSkills and their Superwork records. Use when changing reusable Agent instructions, skill routing, workflow layers, or skill coverage.
---

# Skill Maintenance Action

## Inputs

The skill purpose, trigger scenarios, target Skill directory, existing Skills, and project Plan task.

## Procedure

1. Read the relevant Skills under `Agent/src/AgentSkills/` and the applicable ProjectValidation/ProjectData records. Record the Skills as source content of the Agent Environment and AgentSkills Domain; this Environment represents external Agents and does not imply an internal Agent runtime.
2. Keep task selection and process order in workflow Skills; keep repeatable procedures, inputs, and outputs in action Skills. Do not duplicate project rules in either layer.
3. Give every Skill a distinct name, clear trigger description, bounded responsibility, and direct references to related Skills. Avoid empty placeholders and unresolved decisions.
4. Update the Skill files directly and update project records through MCP only when their documented responsibilities changed. When routing, triggers, or procedures change a primary project flow, also read and update the corresponding `ProjectRecord.workflows` guide through MCP so the onboarding description stays actionable. Update skill-coverage assertions where skill structure or triggers change.
5. Check all names, references, triggers, and files, then report exact coverage against the agreed action inventory.
6. After every Skill source change, use `superwork-action-refresh-mcp-skills` to identify and synchronize the actual installation directory, then verify loading in a fresh session. If the target directory is not available in the current environment, report the exact remaining host action instead of claiming the Skill is refreshed. Updating a project record alone does not require a Skill or MCP restart.

## Output

Return the workflow/action inventory, changed Skill paths, updated project records, validation evidence, and any action from the inventory not yet represented.
