# 019 Superwork

019 Superwork is a local workbench for people and AI agents to manage project plans and verification results. Its product documentation and project records live in `.Superwork/`.

## Run locally

Requirements: Node.js 20.9 or newer.

```bash
npm ci --prefix Backend
npm ci --prefix Frontend
npm --prefix Frontend run dev
```

Open <http://127.0.0.1:9664>. The Frontend coordinator starts or reuses the Backend on `127.0.0.1:9666` and serves the web UI on `127.0.0.1:9664`.

## Install the project Skills

The source of truth for this repository's Skills is `Agent/src/AgentSkills/<skill-id>/SKILL.md`. Codex discovers user Skills from `~/.agents/skills/` and project Skills from `.agents/skills/`. To install all 019 Skills for the current user:

```bash
mkdir -p "$HOME/.agents/skills"
cp -R Agent/src/AgentSkills/. "$HOME/.agents/skills/"
```

To install them only for this checkout, use `mkdir -p .agents/skills` and copy the same source contents there instead. Start a new Codex session after installing Skills so it can discover them.

## Connect Codex to the local MCP

Keep the Backend and Frontend running with the local command above, then add the Streamable HTTP MCP endpoint to Codex:

```bash
codex mcp add 019-superwork --url http://127.0.0.1:9664/api/mcp
codex mcp list
```

The Agent connects to the Frontend on port `9664`; the Frontend proxies `/api/mcp` to the Backend on port `9666`. Start a new Codex session and ask it to inspect the 019 project with `read_project_map`. Project documents, tasks, and tests are operated through MCP tools.

## Build and start a release

Run these commands from the repository root after checking out a published release Tag:

```bash
npm ci --prefix Backend
npm ci --prefix Frontend
SUPERWORK_VERSION="$(git describe --tags --abbrev=0)" npm --prefix Frontend run build
npm --prefix Frontend start
```

The UI is served at <http://127.0.0.1:9664>; the coordinator starts or reuses the Backend at `127.0.0.1:9666`.
