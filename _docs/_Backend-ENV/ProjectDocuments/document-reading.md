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

## 边界

- Markdown 标题只在围栏外参与章节切分；Feature 标题层级最多按六级标题原样投影。
- 接口伪代码只从 `## 伪代码` 下的 `pseudo` 或 `pseudocode` 围栏读取；围栏内的标题不切断章节。
- 接口以名称和参数列表区分，返回类型的书写差异不改变接口归属；重载接口的伪代码保持分离。
- `readProject()` 内的文档读取缓存只在当前同步请求上下文内复用，不跨请求共享。
- 文档相对路径及其存在的符号链接目标都必须留在文档根目录内。
