# Project Verification

- [ ] Plan stage
  - in: `Agent.Plan`
  - switch: `Plan.status`
  - case revise: out `Agent.Plan`
  - case ready: out `Agent.Build`
  - evidence: Agent 修改 docs 后通过 MCP 请求 `Gateway.serveValidate`，由 Workspace.validateProject 编排完整检查
  - evidence: 失败返回 revise Plan；通过返回 ready Plan，并向 UI 发布 ProjectSnapshot

- [ ] Build stage
  - in: `Agent.Build`
  - evidence: 只读取 ready Plan 与正式文档，产出 BuildResult

- [x] Environment composition
  - out: Backend ENV + UI ENV + Agent ENV
  - evidence: App 连接 Backend/UI；Mcp 连接 Agent/Backend
