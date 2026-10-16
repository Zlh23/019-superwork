# Alpha 1.1 · My AI Workspace

只保留 Environment、Domain、Aspect、Feature、源码和接口的最小阅读工作台。

Backend 读取 `_docs/` 并检查结构及源码归属；UI 展示结构导航、可展开 Feature 卡片、源码树和接口文字。接口保留签名、说明及伪代码。没有 Agent、流程编译器、Diagram、StageMap、Control Flow 或状态图。

Backend 与 UI 独立安装和运行：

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

Backend 默认 `127.0.0.1:9765`，UI 默认 `127.0.0.1:9664`。打开 [工作台](http://127.0.0.1:9664/?project=010-my-ai-workspace)。

只读 API：`GET /api/projects`、`GET /api/project?name=...`。协议见 [_docs/bridge/app-bridge.openapi.yaml](_docs/bridge/app-bridge.openapi.yaml)。

分别在两个 Environment 运行 `npm test` 和 `npm run typecheck`，UI 另提供 `npm run lint`、`npm run build`。

[项目结构](_docs/__Project.md) · [架构](_docs/__Architecture.md)
