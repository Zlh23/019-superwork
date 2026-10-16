# 基础文档读取

实现 Interface：`readProject()`

## 从项目文档定位 Environment 和 Domain

- Project 文档中的链接用于发现 Environment。
- Domain 通过子目录中的同名主文档发现。
- 旧声明只用于提取结构名称和接口签名。

## 从接口 README 读取签名和完整说明

- Domain 的 `Interfaces/` 子目录为每个接口提供一个 README 文件。
- README 的一级标题提供接口签名，其余 Markdown 内容构成接口文档。
- 旧声明只用于提取结构名称和接口签名。

## 按能力组呈现 Aspect 中的项目 Feature

- Domain 目录中除主文件和 `Interfaces/` 子目录外的 Markdown 文件按 Aspect 读取。
- Aspect 的二级标题定义一个 Feature Group。
- Feature Group 标题下的 Markdown 列表项各自定义一个项目 Feature。
- 每个项目 Feature 使用一个句子表达，并且必须属于一个 Feature Group。
- 每个 Feature Group 至少包含一个项目 Feature。
- 普通段落和简介不会生成 Feature。

## 分别读取各 Aspect 的接口实现声明与源码归属

- Aspect 中的「实现 Interface」声明用于确定其实现的接口。
- 接口 README 按签名从 `Interfaces/` 子目录读取。
- 源码归属仅由项目级 `_docs/__SourceMap.json` 决定。

## 限制文档解析范围并隔离请求缓存

- 围栏内的标题不会参与 Markdown 章节切分。
- 接口签名按名称和参数列表区分，返回类型的书写差异不会改变接口归属。
- 重载接口的 README 会分别保留。
- `readProject()` 的文件缓存只在当前同步请求内复用，不会跨请求共享。
- 文档相对路径及其符号链接目标必须位于文档根目录内。
- 缺少一级标题的 README 不会生成接口定义。
