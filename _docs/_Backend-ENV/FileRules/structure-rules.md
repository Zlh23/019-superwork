# 结构与源码规则

实现 Interface：`prepareSourceOwnership()`、`validateDocumentRules()`


## 结构唯一性

项目内 Domain 名称保持唯一；每个接口必须有独立 README，并且只能由一个 Aspect 实现。接口按完整签名比较，重载接口可由不同 Aspect 分别实现。

## 项目级源码映射

`_docs/__SourceMap.json` 使用精确源码路径映射到一个或多个 Aspect。每个 Environment/src 中的真实源码必须至少映射到一个存在的 Aspect；不存在的源码、Aspect、路径越界和符号链接均为错误。允许多个 Aspect 认领同一源码。源码位置仍须符合所属 Environment 和 Domain 的目录边界。

## 真实源码与行数

映射文件只列真实源码，不支持 glob；扫描到未映射源码时报错。真实源码按实际行数统计，零行文件仍计为 0 行。
