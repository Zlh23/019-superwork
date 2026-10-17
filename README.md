# My Alpha Workspace

Environment、Domain、Aspect、Feature、接口说明和源码归属都通过 Alpha Workspace MCP 获取或修改。`.Alpha_Workspace/project.json` 是内部存储文件；Agent 不直接读取或编辑它。

## 项目与 MCP

MCP 地址：`http://127.0.0.1:9765/mcp`。每次请求传项目目录标识 `010-my-ai-workspace`；显示名为 **My Alpha Workspace**。

可用工具：`state`、`environment`、`domain`、`aspect`、`source_ownership`。更新项目文档后立即回读并调用 `state` 检查警告。

## 前端关注范围

主 UI 只展示 `scope: main` 的 Environment：`Backend ENV` 和 `UI ENV`。Control Flow 图示作为独立 Demo 应用运行，不属于 main UI 的页面或依赖。

`scope: demo` 的 `Diagram Demo Environment` 位于 `Demo/Diagram Demo Environment`，由它自己的客户端、依赖和开发端口运行。它不导入 main UI 或 Backend 实现。`Test/legacy-verification` 仅保留旧版验收材料归档，不属于项目 Environment。根目录保留主项目 Environment、`.Alpha_Workspace`、`Demo`、`Test` 归档和本 README；调试脚本、依赖和运行结果放在所属 Environment 内。

## Environment 端口

| Environment | 用途 | 本地端口 |
| --- | --- | ---: |
| `Backend ENV` | HTTP 快照与 Alpha Workspace MCP | 9765 |
| `UI ENV` | 主项目阅读界面 | 9664 |
| `Demo/Diagram Demo Environment` | 独立 Control Flow 客户端 | 9674 |

## 启动

Backend：

```bash
cd "Backend ENV"
npm ci
npm run dev
```

Control Flow Demo：

```bash
cd "Demo/Diagram Demo Environment"
npm ci
npm run dev
```

主 UI：

```bash
cd "UI ENV"
npm ci
npm run dev
```
