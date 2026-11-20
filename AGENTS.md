# Superwork 文档与任务记录规则

## 外部 Agent 工作方式

- 本项目不启动或依赖内部项目任务 Agent，也不管理 Codex CLI thread、写入权、会话锁或 Agent 模型配置。
- 外部 Agent 通过本机 MCP 读取项目文档与当前 Roadmap/Plan，并用局部补丁维护任务说明、验收标准、关联目标和验收证据。任务记录是跨 Agent 与用户共享的持久上下文。
- 按当前工作加载 `Agent/src/AgentSkills/<skill-name>/SKILL.md` 中必要的 Skill。实现任务可读 `superwork-flow-implementation`；只读源码/文档审查可读 `superwork-flow-maintenance-review`。Skill 说明如何工作，项目记录保存当前任务事实和结果。
- 项目专属目录、契约、测试和发布要求以 `ProjectValidation` Domain 的 `project-validation-rules` Feature 为准。Skill 说明 Agent 如何工作，不复制这份规则；其他 Superwork 记录写项目事实和真实行为。

不要直接手改或绕过校验去写 `.Superwork/**/*.json`。首次使用时分别运行 `npm --prefix Backend install` 和 `npm --prefix Frontend install`。再启动 Frontend（`npm --prefix Frontend run dev`），由启动器启动或复用独立 Backend；通过本机 MCP Streamable HTTP 端点 `http://127.0.0.1:9664/api/mcp` 读取或更新项目文档，以 MCP 实时工具 Schema 为准，不在此文件维护重复的工具清单。

先读必要的项目索引和目标实体，再按稳定 ID 提交局部补丁，不要提交整份 JSON。地图可按 Environment/Domain 收窄；默认不含全局关系图。补丁响应已包含诊断，只有需要核实关系或索引时才重读地图。Backend 会串行校验并原子提交，且同步 Interface 图绑定。不要传任意路径或源码内容。MCP 不可用时停止文档写入并报告阻塞。

JSON 没有注释语法，因此本自动加载说明文件是放置该规则的合适位置。
