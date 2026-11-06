---
name: superwork-action-skill-maintenance
description: Creates, reorganizes, and verifies Agent Environment Skills and their Superwork records. Use when changing reusable Agent instructions, skill routing, workflow layers, or skill coverage.
---

# Skill Maintenance Action

## Inputs

The skill purpose, trigger scenarios, target Agent Environment, existing Skills, and project Plan task.

## Procedure

1. Read all current Skills and the Agent Environment's Domain/Feature records. Identify which instructions describe reusable methods and which belong to ProjectValidation or project data.
2. Keep task selection and process order in workflow Skills; keep repeatable procedures, inputs, and outputs in action Skills. Do not duplicate project rules in either layer.
3. Give every Skill a distinct name, clear trigger description, bounded responsibility, and direct references to related Skills. Avoid empty placeholders and unresolved decisions.
4. Update Agent Environment source records through MCP so documented skill responsibilities match the files. Update skill-coverage tests where skill structure or triggers change.
5. Check all names, references, triggers, and files, then report exact coverage against the agreed action inventory.

## Output

Return the workflow/action inventory, changed Skill paths, updated project records, validation evidence, and any action from the inventory not yet represented.
