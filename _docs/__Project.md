# Alpha 1.1

## 简介

Alpha 1.1 是项目基础结构阅读工作台，只保留 Environment、Domain、Aspect、Feature、源码和接口。Backend 读取结构文档、建立源码归属并交付 JSON；UI 提供结构导航、Feature 卡片、源码树和接口文字阅读。

## Environment

- [Backend ENV](_Backend-ENV/_Backend-ENV.md)
- [UI ENV](_UI-ENV/_UI-ENV.md)

## 结构规则

Environment 包含 Domain；Domain 包含 Aspect、接口 README 和 Feature。接口 README 是独立 Markdown 文件，右侧原样渲染 Markdown。Aspect 只描述 Feature，并通过「实现 Interface」关联接口；源码归属由项目级 `_docs/__SourceMap.json` 单独维护，不从接口或 Feature 文档推导。

`_docs/__SourceMap.json` 将每个 Environment/src 下的真实源码路径映射到一个或多个 Aspect；每个源码至少被一个 Aspect 认领。映射必须指向存在的文件和 Aspect，不允许路径越界或符号链接。接口仍由一个 Aspect 实现；Domain 名称在项目内唯一。

Domain 与 Aspect 使用联合外框，Environment 位于框外；分隔条支持拖动。布局和阅读位置仅保存在浏览器。
