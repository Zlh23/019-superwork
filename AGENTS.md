# AGENTS.md · My AI Workspace（010）

## 当前产品事实

本仓实现 controlled-flow 文档的装载、解析、校验和 UI 投影，并设计一个不属于产品运行时的
Agent ENV 通过 `document-first-change` Skill 组织 `Plan → Build`：每次 Plan 先更新拥有事实的正式文档，再经 MCP 请求 Backend Validate；只有 ready Plan 才能进入 Build 并依据文档修改系统。

## 工作规则

1. 语义链固定为 `docs → parse/resolve/validate → FlowIR → sequenceModel → layout → SVG`。
2. 检测器拒绝歧义，renderer 不补语义；Layout 不从坐标猜 Call。
3. 工作台分为独立流程层：协作层 `Plan` / `Build`，生命层 `Start` / `Update` / `End`，层间不画 Stage 转移；Plan 的失败重试由下一次独立 Invocation 表达，不伪装成同一次调用中的几何回环。
4. Project Stage 可以引用 Backend、UI 或 Agent ENV 中真实声明的 Interface；Agent Interface 不得伪装成产品运行时调用。
5. Agent 的复杂判断属于 Agent Domain 和 `document-first-change` Skill；Compiler 只承担机械可判断的文档检查。
6. Diagram 规则分别维护在 `docs/_UI-ENV/Diagram/` 的布局、视口和动画设计中。
7. 修改 docs 后必须运行文档校验、`npm test`、`npx tsc --noEmit`，并在涉及 UI 时查看真实画面。
8. 当前状态与验证证据只维护在 `docs/__Progress.md`，未完成问题只维护在 `docs/__Problem-Audit.md`；Agent 指路文件与历史交接只提供入口和注明日期的历史记录。

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
