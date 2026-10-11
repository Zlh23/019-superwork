# My AI Workspace（010）

以 `docs/` 为唯一设计来源的 controlled-flow 文档编译与浏览工作台：

```text
docs → parse / resolve / validate → FlowIR → sequenceModel
     → StageMap / Control Flow → 文档面板与 Overlay
```

Backend 负责项目发现、编译、Present 会话、Annotation 集合与 MCP；UI 分为 Layout（页面组合与分栏）、Context（项目快照、阅读状态与 Focus）、Documents（文档阅读界面）、Diagram（图形呈现）与 Review（通知/Pending/批注评审）；独立 Present UI 已弃用，Backend 旧会话 API 暂保留兼容。Agent ENV 定义文档先行的协作流程，不属于产品运行时。

工作台顶层为 Start / Update / End，Update 包含 Plan / Build 子 Stage。父级卡片可以打开子图，通过祖先目录返回；旧平面项目保持兼容。StageMap 表达阶段入口、出口与转移；Control Flow 表达阶段内 Domain 的 Interface 调用与消息流。

```bash
cd /home/zlh/projects/010-my-ai-workspace
npm run install:envs
npm run dev
```

`install:envs` 分别在 Backend ENV 和 UI ENV 安装各自的依赖，不在根目录安装或提升依赖。`dev` 同时启动 Backend（9765）和 UI（9664）。打开 <http://127.0.0.1:9664/?project=010-my-ai-workspace>。MCP 入口为 `/api/mcp`。

- 产品与 Stage：[`docs/__Project.md`](./docs/__Project.md)
- 实现边界：[`docs/__Architecture.md`](./docs/__Architecture.md)
- 源码归属规则：[`docs/__Source-Layout.md`](docs/_Backend-ENV/FileRules/source-layout.md)
- 语言契约：[`docs/__Controlled-Flow-Spec.md`](docs/_Backend-ENV/FileRules/controlled-flow.md)
- 当前状态与验证证据：[`docs/__Progress.md`](./docs/__Progress.md)
- 未完成问题：[`docs/__Problem-Audit.md`](./docs/__Problem-Audit.md)

修改前先更新所属正式文档；修改后执行文档校验、`npm test`、`npm run typecheck` 和 `npm run build`。涉及 UI 的变化还需真实浏览器验证。历史交接不替代当前状态记录。

### 文件规则

统一入口为 [Backend FileRules](docs/_Backend-ENV/FileRules/FileRules.md)，包含文档格式、源码归属、语言与 Pending 渐进设计。
