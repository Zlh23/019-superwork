# 基础文档读取

实现 Interface：`readProject()`

实现文件：`Backend ENV/src/ProjectDocuments/**`、`Backend ENV/src/shared/**`

## Environment 与 Domain 发现

从 Project 链接读取 Environment；按 Domain 子目录中的同名主文档发现 Domain。旧声明只用于提取结构名称和接口签名。

## Aspect 与 Feature 阅读

Domain 目录中除主文件与 types.md 外的 Markdown 是 Aspect。二级标题生成 Feature 卡片，下级标题成为嵌套 Feature；简介和接口伪代码不混入卡片。

## 源码和接口关联

Aspect 的实现文件声明建立源码归属，实现 Interface 声明将接口归属于对应 Aspect；接口伪代码按签名关联，保持原始文字。

## 伪代码

```pseudo
readProject()
  $ 读取 Project 中的 Environment 链接
  $ 发现 Domain 主文件与 Aspect 文档
  $ 投影 Feature 卡片、接口签名及文字伪代码

```
