# Alpha Workspace access rule

Never open, read, parse, or edit `.Alpha_Workspace/project.json` directly. First use the `alpha-workspace-context` Skill, then use the registered Alpha Workspace MCP tools to search, read, or update project documents and ownership records. If the MCP is unavailable, stop project-document operations and report the blocker; do not fall back to the backing JSON. JSON has no comment syntax, so this automatically loaded instruction file is the valid place for this rule.
