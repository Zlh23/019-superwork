# 结构与源码规则

实现 Interface：`prepareSourceOwnership()`、`validateDocumentRules()`

## 验证项目结构与接口归属

- Domain 名称在项目内保持唯一。
- 每个接口只由一个 Aspect 实现；接口按名称及参数列表区分，重载接口可分别实现。
- 每个 Feature Group 至少包含一个项目 Feature。
- Aspect 以 `aspect` 保存前端显示名称，不存文件名 ID 或重复的 title；同一 Domain 内名称唯一。

## 从项目 JSON 验证源码归属

- `_docs/project.json` 使用 `schemaVersion: 3`；`sourceOwnership` 使用精确源码路径，将源码映射到一个或多个 Aspect path。
- Aspect path 格式为 `Environment//Domain//Aspect`，例如 `Backend ENV//Gateway//HTTP 文档读取`。
- 每个 Environment/src 中的真实源码至少由一个存在的 Aspect 认领。
- 不存在的源码或 Aspect、越界路径和符号链接均视为错误。
- 同一源码可被多个 Aspect 认领；源码仍须位于所属 Environment 和 Domain 的目录范围内。
- 映射只列真实源码路径，不支持 glob；未映射源码报错，行数按实际内容统计，零行文件为 0。
- 校验过程不修改源码或项目 JSON。
