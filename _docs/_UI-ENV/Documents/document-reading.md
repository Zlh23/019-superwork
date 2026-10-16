# 结构内容阅读

实现 Interface：`EnvironmentPanel()`、`AspectPanel()`、`InterfaceExplanation()`


## Alpha 1.1 清理记录

- 删除未消费函数：`parseDomainMaintainedState()`、`formatOverviewMarkdown()`、`markTypeRefsInHtml()`
- 删除未消费类型与视图：`OverviewSectionId`、`OverviewSections`、`ParsedOverview`、`OverviewSectionsView()`
- 删除未消费解析器：`parseOverviewSections()`（含内部别名集与 `normalizeHeading()`）
- 删除未消费 CSS：`.overview-sections` 包装样式
- `TYPE_REF_RE` 改为模块内私有常量（无消费者导入）
- 移除不属于六项阅读结构的 Type Hover、类型目录解析及 `{{Type}}`/Domain 接口文本增强；README 按 Markdown 原文渲染
- 移除 EnvironmentPanel 中未消费的类型 re-export：`EnvironmentDoc`、`EnvDomain`、`DomainInterface`（消费者均从 shared/bridge 或 Context 直接导入）
- `DomainSection` 改为模块内私有函数（无外部消费者）

## Feature 卡片

每个标题主题对应一个 Feature，保留原有可展开卡片和嵌套结构，不增加 Feature 标签或独立简介。

## 源码树与归属

源码由项目级 `_docs/__SourceMap.json` 映射到 Aspect；按真实目录组织，仅展示该 Aspect 认领的真实源码文件及实际行数，保留稳定编号；单子目录链可合并展示，文件按实际行数排序。同一源码可出现在多个 Aspect 下。

## 接口 README

接口列表可点击，选中后在右侧用 Markdown 渲染对应接口 README 的完整内容。UI 不提取或拼装伪代码，也不把接口和源码建立关联。
