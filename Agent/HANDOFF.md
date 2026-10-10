# 交接入口：010-my-ai-workspace

## 当前交接（2026-10-09）

从 `docs/__Project.md`、`docs/__Architecture.md`、`docs/__Progress.md` 与 `docs/__Problem-Audit.md` 读取当前设计、证据和开放问题；本文件不复制当前状态。源码认领与目录契约见 `docs/__Source-Layout.md`。

本轮为结构与文档整理。下一轮功能修复按 Problem-Audit 中的顺序开展，先更新所属正式设计再改实现；不能使用下面的历史 Stage、warning 数量或运行证据作为当前结论。

## History · 2026-10-02（已被当前正式文档取代）

当前事实以 [`../docs/__Project.md`](../docs/__Project.md)、
[`../docs/__Architecture.md`](../docs/__Architecture.md) 和
[`../docs/__Progress.md`](../docs/__Progress.md) 为准。

## 当前产品结构

- Backend：Catalog 负责发现与安全路径，Compiler 负责文档编译，PresentStore 负责人机问答会话，McpServer 负责本项目 MCP 入口与工具分发。
- UI：Layout 负责整页布局与状态，Diagram 负责自制图与 overlay，Floating 负责问答浮层。
- 产品 Environment 只有 Backend ENV 与 UI ENV；`Agent/` 只是历史记录目录。
- 当前 Stage：发现、加载、浏览、问答。
- 当前 Bridge：App（ProjectCatalog、ProjectRequest、ProjectSnapshot、PresentPoll、PresentView、PresentAnswer）。
- 每个独立 Domain 文档必须包含 Domain 实现契约；它位于 Interface 与未来 Method 设计之间，
  不进入 CallStructure 或时序图，也不使用额外 Module 层。

## 本轮额外修复

合并文档源时，parser 过去忽略 `project:` 而没有退出最后一个 Environment 上下文，
会把 Project import 错挂到前一个 Environment。现在 `project:` 会显式重置解析上下文，并有回归测试。

## 当前证据

- `npm test`：以最新执行结果为准，见 `docs/__Progress.md`。
- `npx tsc --noEmit`：pass。
- `validateWorkspaceDocs('./docs')`：0 error / 0 warning。
- `npm run build`：pass；保留 3 条既有动态文件系统 tracing warning。
- Chrome 视觉验收：待本轮重新执行并记录。
- `docs/test` 的 `[x]` 状态会正确显示为通过，不再被 `in:` 字段覆盖。

历史记录只用于追溯，不得覆盖当前契约。
