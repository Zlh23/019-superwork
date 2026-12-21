# 019 Superwork

019 Superwork is a local web workbench for people and AI agents to work with project plans and verification results. Project records and product documentation live in `.Superwork/`; this README covers setup and deployment.

## Local development

Requires Node.js 20.9 or newer.

```bash
npm ci --prefix Backend
npm ci --prefix Frontend
npm --prefix Frontend run dev
```

Open <http://127.0.0.1:9664>. The frontend coordinator starts the Backend on port `9666` and the web frontend on port `9664`. Configure MCP clients to use <http://127.0.0.1:9664/api/mcp>; the frontend proxies MCP requests to the Backend at port `9666`.

## Build and run

```bash
SUPERWORK_VERSION=<release-tag> npm --prefix Frontend run build
npm --prefix Frontend start
```

The start command launches or reuses the Backend and serves the web frontend on port `9664`.
