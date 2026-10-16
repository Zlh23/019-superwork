# 结构内容阅读

实现 Interface：`EnvironmentPanel()`、`AspectPanel()`、`InterfaceExplanation()`


## 浏览项目中的功能特性

- 每个 Feature Group 显示为一张可折叠卡片，卡片标题使用组标题。
- 卡片主体使用项目符号列表展示组内的项目 Feature。
- 每个 Feature 是一句项目功能描述，并且必须归属于一个 Feature Group。
- 每个 Feature Group 至少包含一个 Feature。
- 卡片不显示额外的“Feature”标签，也不允许递归子卡片。

## 查看各方面认领的真实源码

- `_docs/project.json` 中的 `sourceOwnership` 将真实源码映射到对应 Aspect。
- 源码树只展示当前 Aspect 认领的真实源码文件及其实际行数，显示在右侧接口栏上方，与左侧接口列表横向并列。
- 文件保留稳定编号，单子目录链可以合并展示，文件按行数排序。
- 同一源码可以被多个 Aspect 认领。

## 阅读完整接口说明

- 接口列表显示在右侧接口栏上方左侧，与右侧源码树横向并列，位于接口 Markdown 内容上方。
- 接口列表中的条目可以选择。
- 选中接口后，右侧会按 Markdown 渲染 JSON 中保存的完整接口文字。
- UI 不提取或拼装伪代码，也不把接口与源码建立关联。
