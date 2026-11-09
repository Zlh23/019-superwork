# Superwork 文档访问规则

## 按角色和任务加载 Agent Skill

- 主 Agent 需要把项目工作交给持久项目会话时，加载 `Agent/src/MainAgent/Skills/main-agent-project-delegation/SKILL.md`；主 Agent 负责组织委派和汇报，不复述项目内的实施流程。
- 项目 Agent 实施代码或文档变更时，加载 `Agent/src/ProjectAgent/Skills/superwork-flow-implementation/SKILL.md`。
- 项目 Agent 审查源码与项目记录是否语义对齐时，加载 `Agent/src/ProjectAgent/Skills/superwork-flow-maintenance-review/SKILL.md`。
- 同一项目任务既需要审查又需要实施时才加载两者；普通任务无需无差别读取全部 Skill。
- 项目专属目录、契约、测试和发布要求以 `ProjectValidation` Domain 的 `project-validation-rules` Feature 为准。Skill 说明 Agent 如何工作，不复制这份规则；其他 Superwork 记录写项目事实和真实行为。

不要直接手改或绕过校验去写 `.Superwork/**/*.json`。首次使用时分别运行 `npm --prefix Backend install` 和 `npm --prefix Frontend install`。再启动 Frontend（`npm --prefix Frontend run dev`），由启动器启动或复用独立 Backend；通过本机 MCP Streamable HTTP 端点 `http://127.0.0.1:9664/api/mcp` 读取或更新项目文档，以 MCP 实时工具 Schema 为准，不在此文件维护重复的工具清单。

先读必要的项目索引和目标实体，再按稳定 ID 提交局部补丁，不要提交整份 JSON。地图可按 Environment/Domain 收窄；默认不含全局关系图。补丁响应已包含诊断，只有需要核实关系或索引时才重读地图。Backend 会串行校验并原子提交，且同步 Interface 图绑定。不要传任意路径或源码内容。MCP 不可用时停止文档写入并报告阻塞。

JSON 没有注释语法，因此本自动加载说明文件是放置该规则的合适位置。
