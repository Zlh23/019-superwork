# Alpha 1.1

## 简介

Alpha 1.1 是项目基础结构阅读工作台，只保留 Environment、Domain、Aspect、Feature、源码和接口。Backend 读取结构文档、建立源码归属并交付 JSON；UI 提供结构导航、Feature 卡片、源码树和接口文字阅读。

## Environment

- [Backend ENV](_Backend-ENV/_Backend-ENV.md)
- [UI ENV](_UI-ENV/_UI-ENV.md)

## 结构规则

Environment 包含 Domain；Domain 包含 Aspect；Aspect 中按 Markdown 标题组织 Feature 卡片，并通过「实现文件」「实现 Interface」关联源码和接口。接口仅保留签名、说明与文字伪代码。Aspect 不要求简介，Feature 不显示额外标签。

源码只能由所属 Environment / Domain 的 Aspect 认领。一个接口对应一个实现 Aspect。Domain 名称在项目内唯一。

Domain 与 Aspect 使用联合外框，Environment 位于框外；分隔条支持拖动。布局和阅读位置仅保存在浏览器。
