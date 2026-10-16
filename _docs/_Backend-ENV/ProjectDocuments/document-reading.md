# 基础文档读取

实现 Interface：`readProject()`

## Environment 与 Domain 发现

从 Project 链接读取 Environment；按 Domain 子目录中的同名主文档发现 Domain。旧声明只用于提取结构名称和接口签名。
## 接口定义

Domain 的 `Interfaces/` 子目录包含一个接口 README 文件。每个 README 的一级标题是接口签名，其余 Markdown 内容是接口文档。旧声明只用于提取结构名称和接口签名。

## Aspect 与 Feature 阅读

Domain 目录中除主文件与 Interfaces 子目录外的 Markdown 是 Aspect。二级标题生成 Feature 卡片，下级标题成为嵌套 Feature；简介不混入卡片。
## 源码和接口关联

Aspect 的「实现 Interface」声明将接口归属于对应 Aspect；接口 README 按签名从 Interfaces 子目录加载。源码归属仅由项目级 `_docs/__SourceMap.json` 决定。

## 边界

- Markdown 标题只在围栏外参与章节切分；Feature 标题层级最多按六级标题原样投影。
- 接口 README 的一级标题是签名，其余内容是接口文档；围栏内的标题不切断内容。
- 接口以名称和参数列表区分，返回类型的书写差异不改变接口归属；重载接口的文档保持分离。
- `readProject()` 内的文档读取缓存只在当前同步请求上下文内复用，不跨请求共享。
- 文档相对路径及其存在的符号链接目标都必须留在文档根目录内。
- 没有一级标题的 README 被跳过，不生成接口定义。
