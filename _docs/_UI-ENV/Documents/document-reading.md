# 结构内容阅读

实现 Interface：`EnvironmentPanel()`、`AspectPanel()`、`InterfaceExplanation()`

实现文件：`UI ENV/src/Documents/**`、`UI ENV/src/shared/bridge/ProjectDocuments/**`

## Alpha 1.1 清理记录

- 删除未消费函数：`parseDomainMaintainedState()`、`formatOverviewMarkdown()`、`markTypeRefsInHtml()`
- 删除未消费类型与视图：`OverviewSectionId`、`OverviewSections`、`ParsedOverview`、`OverviewSectionsView()`
- 删除未消费解析器：`parseOverviewSections()`（含内部别名集与 `normalizeHeading()`）
- 删除未消费 CSS：`.overview-sections` 包装样式
- `TYPE_REF_RE` 改为模块内私有常量（无消费者导入）

## Feature 卡片

每个标题主题对应一个 Feature，保留原有可展开卡片和嵌套结构，不增加 Feature 标签或独立简介。

## 源码树与归属

源码按真实目录组织，仅展示已解析的真实源码文件及实际行数，保留稳定编号；单子目录链可合并展示，文件按实际行数排序。

## 接口签名与伪代码

接口列表可点击，选中后在右侧显示签名与文字伪代码；不生成图形或调用投影。

## 伪代码

```pseudo
EnvironmentPanel()
  $ 显示 Environment 和 Domain 导航及正文
  $ 将选择写入唯一 Focus

AspectPanel()
  $ 选择当前 Domain 下的 Aspect
  $ 显示可展开 Feature 卡片和源码树
  $ 点击接口时更新右侧文字内容

InterfaceExplanation()
  $ 显示接口签名与说明
  $ 原样显示文字伪代码

```
