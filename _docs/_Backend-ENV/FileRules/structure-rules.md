# 结构与源码规则

实现 Interface：`prepareSourceOwnership()`、`validateDocumentRules()`

## 避免 Domain 重名或接口重复归属

- Domain 名称在项目内保持唯一。
- 每个接口都有独立 README，并且只由一个 Aspect 实现。
- 接口按完整签名比较，重载接口可由不同 Aspect 分别实现。

## 明确每个源码文件被哪些 Aspect 认领

- `_docs/__SourceMap.json` 使用精确源码路径把源码映射到一个或多个 Aspect。
- 每个 Environment/src 中的真实源码至少映射到一个存在的 Aspect。
- 不存在的源码或 Aspect、越界路径和越界符号链接均视为错误。
- 多个 Aspect 可以认领同一源码，源码路径仍须位于所属 Environment 和 Domain 的目录范围内。

## 找出未被认领的源码并统计真实行数

- 映射文件只列真实源码路径，不支持 glob。
- 未映射的真实源码会触发错误。
- 源码行数按实际内容统计，零行文件的行数为 0。
