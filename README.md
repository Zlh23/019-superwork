# My AI Workspace（010）

以 `docs/` 为唯一设计来源的 controlled-flow 文档编译与浏览工作台：

```text
docs → parse / resolve / validate → FlowIR → sequenceModel
     → StageMap / Control Flow → 文档面板与 Overlay
```

Backend 负责项目发现、编译、Present 会话、Annotation 集合与 MCP；UI 负责文档导航、图形投影、问答与批注视图。Agent ENV 定义文档先行的协作流程，不属于产品运行时。

工作台保留 Plan / Build 协作层与 Start / Update / End 生命层。StageMap 表达阶段入口、出口与转移；Control Flow 表达阶段内 Domain 的 Interface 调用与消息流。

```bash
cd /home/zlh/projects/010-my-ai-workspace
npm install
npm run dev
```

打开 <http://127.0.0.1:9664/?project=010-my-ai-workspace>。MCP 入口为 `/api/mcp`。

- 产品与 Stage：[`docs/__Project.md`](./docs/__Project.md)
- 实现边界：[`docs/__Architecture.md`](./docs/__Architecture.md)
- 源码归属规则：[`docs/__Source-Layout.md`](./docs/__Source-Layout.md)
- 语言契约：[`docs/__Controlled-Flow-Spec.md`](./docs/__Controlled-Flow-Spec.md)
- 当前状态与验证证据：[`docs/__Progress.md`](./docs/__Progress.md)
- 未完成问题：[`docs/__Problem-Audit.md`](./docs/__Problem-Audit.md)

修改前先更新所属正式文档；修改后执行文档校验、`npm test`、`npx tsc --noEmit` 和 `npm run build`。涉及 UI 的变化还需真实浏览器验证。历史交接不替代当前状态记录。
