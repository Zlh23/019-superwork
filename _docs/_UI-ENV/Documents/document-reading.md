# 结构内容阅读

实现 Interface：`EnvironmentPanel()`、`AspectPanel()`、`InterfaceExplanation()`


## Feature Group 阅读

- 每个 Feature Group 显示为一张可折叠卡片，卡片标题使用组标题。
- 卡片主体使用项目符号列表展示组内的项目 Feature。
- 每个 Feature 是一句项目功能描述，并且必须归属于一个 Feature Group。
- 每个 Feature Group 至少包含一个 Feature。
- 卡片不显示额外的“Feature”标签，也不允许递归子卡片。

## 源码树与归属

- 项目级 `_docs/__SourceMap.json` 将真实源码映射到对应 Aspect。
- 源码树只展示当前 Aspect 认领的真实源码文件及其实际行数。
- 文件保留稳定编号，单子目录链可以合并展示，文件按行数排序。
- 同一源码可以被多个 Aspect 认领。

## 接口 README

- 接口列表中的条目可以选择。
- 选中接口后，右侧会按 Markdown 渲染对应 README 的完整内容。
- UI 不提取或拼装伪代码，也不把接口与源码建立关联。
