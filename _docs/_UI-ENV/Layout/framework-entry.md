# Next 框架装配

实现文件：`UI ENV/src/Layout/framework/**`

Layout/framework 实现 Next 页面装配、根 layout 和全局样式。UI ENV/app 仅为工程根路由清单，直接导出对应 Domain 实现；API 导出 Backend 对应处理器，不承载函数体。

## 目录边界

所有实现位于 Domain 自己目录，框架要求不豁免 src 规则。清单必须通过独立薄入口检查。

## 滚动条配色

全局滚动条采用与深色正文协调的低对比灰色：槽为 #15181d、滑块为 #343c46、悬停为 #4b5664。保持12px槽宽，不改变既有滚动占位和布局。

## 重构目标与实现迁移

该设计承担：维护 Next page/layout/API 薄入口、UI 同源 HTTP 代理与全局样式装配，遵守独立 Environment 边界。

### 目标契约

将本设计定位为 Next/HTTP adapter：项目 UI 只通过 OpenAPI 对应的 Backend HTTP 契约，route 只校验必要路径并转发请求/响应；清楚登记 pages、SSE、错误传递、全局 CSS 及框架生命周期归属。页面 composition 属 workbench 设计，不在这里声明 Review/Domain handler。

### 审查基线与实现差距

正式设计称 UI API route 导出/调用 Backend handler；实际 `app/api` 是同源 HTTP thin proxy，不能 import Backend source。薄入口检查已有，但其测试只覆盖合成页面入口且不解析 route/proxy 语义；跨 Domain 全局 CSS 装配也未说明。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) App Bridge wire contract；Layout 保留 Domain，`source-layout.md` 既有源码认领规则不变；按 [app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) 已确认契约澄清 Next adapter 职责。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

route 真实行为、代理设计和 no-cross-env-import 门禁一致；至少直接验证代理 URL/method/body/status/SSE 传递；不得导入 Backend 源码。运行 UI route/contract tests 和 UI typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
