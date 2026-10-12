# My AI Workspace（010）

以 `_docs/` 为唯一设计来源的 controlled-flow 文档编译与浏览工作台：

```text
_docs → parse / resolve / validate → FlowIR → projection
     → StageMap / Control Flow → 文档面板与 Overlay
```

Backend 负责项目发现、文档校验、流程编译、Review 批注存取与 HTTP/MCP 接入；UI 分为 Layout（页面组合与分栏）、Context（项目快照、阅读状态与 Focus）、Documents（文档阅读界面）、Diagram（图形呈现）与 Review（通知/Pending/批注评审）。Present 已由 Review 取代，旧 Present 会话与协议入口已退役。Agent ENV 定义文档先行的协作流程，不属于产品运行时。

工作台顶层为 Start / Update / End，Update 包含 Plan / Build 子 Stage。父级卡片可以打开子图，通过祖先目录返回。StageMap 表达阶段入口、出口与转移；Control Flow 表达阶段内 Domain 的 Interface 调用与消息流。

Backend ENV 和 UI ENV 独立安装、启动和验证，仓库根目录不运行 npm 命令，也不保存 npm manifest 或锁文件。

分别在两个终端执行：

```bash
cd "Backend ENV"
npm ci
npm run dev
```

```bash
cd "UI ENV"
npm ci
npm run dev
```

Backend 监听 9765，UI 监听 9664。打开 <http://127.0.0.1:9664/?project=010-my-ai-workspace>。MCP 入口为 `/api/mcp`。

- 产品与 Stage：[`_docs/__Project.md`](./_docs/__Project.md)
- 实现边界：[`_docs/__Architecture.md`](./_docs/__Architecture.md)
- Environment 入口：[Backend](_docs/_Backend-ENV/_Backend-ENV.md)、[UI](_docs/_UI-ENV/_UI-ENV.md)、[Agent](_docs/_Agent-ENV/_Agent-ENV.md)
- 唯一规则入口：[Backend FileRules](_docs/_Backend-ENV/FileRules/FileRules.md)
- 工作过程与当轮验证记录：[`_docs/__Progress.md`](./_docs/__Progress.md)
- 未完成问题：[`_docs/__Problem-Audit.md`](./_docs/__Problem-Audit.md)

修改前先更新所属正式文档。验证时分别在 Backend ENV 和 UI ENV 运行 `npm test`、`npm run typecheck`；生产构建在 UI ENV 运行 `npm run build`。文档校验由 Backend 测试覆盖。涉及 UI 的变化还需真实浏览器验证。历史交接不替代当前状态记录。

### 文件规则

统一入口为 [Backend FileRules](_docs/_Backend-ENV/FileRules/FileRules.md)，包含文档格式、源码归属、语言与 Pending 渐进设计。
