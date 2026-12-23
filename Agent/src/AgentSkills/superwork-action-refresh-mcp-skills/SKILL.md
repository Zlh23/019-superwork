---
name: superwork-action-refresh-mcp-skills
description: Refreshes and verifies the 019 MCP connection or installed Agent Skills after their source or configuration changes.
---

# Refresh 019 MCP and Agent Skills

Use this after changing 019 MCP server/tool registration, MCP connection configuration, or files under `Agent/src/AgentSkills/`. A change only to `.Superwork` project data does not require restarting the server or reloading Skills; verify it with a fresh `read_entity` instead.

## 1. Classify the update

- **Project records only:** confirm the new data through the connected MCP. Do not restart MCP or reinstall Skills.
- **MCP server or tool contract:** inspect changed Backend/Frontend files and identify which running process owns them. Run the relevant typecheck and registered tests before refresh.
- **Agent Skill files:** the repository source of truth is `Agent/src/AgentSkills/<skill-id>/SKILL.md`. Find the actual user-level `~/.agents/skills/` or checkout-level `.agents/skills/` directory used by the target Agent; do not assume a different installation path.
- **Both MCP and Skills:** complete both refresh branches independently.

## 2. Refresh MCP after a server/tool change

1. Restart the process that serves the changed MCP implementation. For 019's local development setup, the MCP handler is served by Backend behind Frontend's `/api/mcp` proxy. If the Frontend coordinator launched Backend, stop that coordinator cleanly from its owning terminal and start `npm --prefix Frontend run dev` again; it starts or reuses Backend. If another supervisor owns Backend or Frontend, use that supervisor rather than launching a duplicate process. Restart only the process whose code changed.
2. Confirm Backend health at `http://127.0.0.1:9666/health` and confirm the configured MCP endpoint remains `http://127.0.0.1:9664/api/mcp` unless the project configuration intentionally changed.
3. Reconnect the MCP in the target Agent host, then inspect the host's current tool list for the changed name, description, and schema. `codex mcp list` confirms configuration only; it does not prove the active conversation loaded a refreshed tool list.
4. Call one safe representative tool and verify its observed result. If the new tool is absent or the old schema remains, the current Skill cannot refresh the host's tool cache from inside that same tool session. Use the host's reconnect/refresh control, or restart the Agent session and check again. Do not claim refresh succeeded until the tool list and a call confirm it.

## 3. Refresh Agent Skills after a Skill change

1. Copy only the changed 019 Skill directory from `Agent/src/AgentSkills/<skill-id>/` to the confirmed installation directory, preserving unrelated Skills. For a full installation, the repository README's copy command installs the complete 019 source collection.
2. Read the installed `SKILL.md` and compare it with the repository source so the target contains the update.
3. Start a new Agent session and invoke or naturally trigger the Skill. A Skill cannot replace instructions already loaded in the current conversation; restart the session to check the updated instructions.
4. Report the installation path and new-session check. If the target Skill directory is unknown or unavailable, leave the source change in place and tell the user exactly which install/reload step is still needed.

## Completion report

Report which layer changed, which service or Skill directory was refreshed, the health/tool/Skill check performed, and any host-only step still outstanding. Do not say that a session's MCP tools or loaded Skills refreshed merely because the source files changed.
