# AGENTS.md · My AI Workspace（010）

## 当前产品事实

本仓实现 controlled-flow 文档的装载、解析、校验和 UI 投影，并设计一个不属于产品运行时的
Agent ENV 通过 `document-first-change` Skill 组织 `Plan → Build`：每次 Plan 先更新拥有事实的正式文档，再经 MCP 请求 Backend Validate；只有 ready Plan 才能进入 Build 并依据文档修改系统。

## 文件规则唯一入口

遵循 [Backend FileRules](docs/_Backend-ENV/FileRules/FileRules.md)，包括文档格式、源码认领、语言和 Pending；本文件只提供工作指路，不维护文件规则副本。

## 工作规则

1. 语义链固定为 `docs → parse/resolve/validate → FlowIR → sequenceModel → 服务端逻辑视图 → UI 几何场景 → UI SVG`。
2. 检测器拒绝歧义，renderer 不补语义；Layout 不从坐标猜 Call。
3. 工作台顶层为 `Start` / `Update` / `End`，`Update` 包含 `Idle` / `Plan` / `Build` 子 Stage；包含关系不伪装成转移，旧平面项目保留兼容查看；Plan 的失败重试由下一次独立 Invocation 表达，不伪装成同一次调用中的几何回环。
4. Project Stage 可以引用 Backend、UI 或 Agent ENV 中真实声明的 Interface；Agent Interface 不得伪装成产品运行时调用。
5. Agent 的复杂判断属于 Agent Domain 和 `document-first-change` Skill；Compiler 只承担机械可判断的文档检查。
6. UI Context 统一项目快照、阅读状态和 Focus；Documents、Diagram、Review 只提交导航意图；Layout 只组合页面和分栏。独立 Present UI 已弃用，旧 Backend/API 暂保留兼容。Diagram 规则分别维护在 `docs/_UI-ENV/Diagram/` 的 Control Flow、StageMap、Overlay 设计中。
7. 修改 docs 后必须运行文档校验、`npm test`、`npm run typecheck`，并在涉及 UI 时查看真实画面。
8. 当前状态与验证证据只维护在 `docs/__Progress.md`，未完成问题只维护在 `docs/__Problem-Audit.md`；Agent 指路文件与历史交接只提供入口和注明日期的历史记录。

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `UI ENV/node_modules/next/dist/docs/` before writing Next.js code. Backend ENV has an independent installation and must not import Next.js or React.

This block is written and re-added by `next dev` — verify at `UI ENV/node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
