# 阅读文档投影

实现文件：`Backend ENV/src/ProjectDocuments/domainRefs.ts`、`Backend ENV/src/ProjectDocuments/extractInterfaceBodies.cjs`、`Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs`、`Backend ENV/src/ProjectDocuments/overviewSections.ts`、`Backend ENV/src/ProjectDocuments/parseDocParts.ts`、`Backend ENV/src/ProjectDocuments/parseEnvTypes.cjs`、`Backend ENV/src/ProjectDocuments/parseTypeDoc.ts`、`Backend ENV/src/ProjectDocuments/stepsToPseudo.cjs`、`Backend ENV/src/ProjectDocuments/structureMeta.cjs`、`Backend ENV/src/ProjectDocuments/typeRefs.ts`

`loadWorkspaceDocs.cjs` 从同一 docs 目录产生前端可阅读的 Project、Environment、Domain、Interface、Type、测试与内部设计模型。

`readProject()` 在该阅读模型根部附带 Backend 内部 `documentFacts`，供 Workspace 转交 FileRules 校验：`environmentDeclarations` 从各 Environment 文件原文分别解析；`designPseudoInterfaces` 记录每份内部设计伪代码实际声明的 Interface 签名。`environment.parts.domains` 是把内部设计实现合并后生成的 UI 阅读投影，不能代替原始 Environment 声明。`documentFacts` 不得并入 `environment.parts`、Workspace 的 UI 响应模型、App Bridge payload 或 FlowIR。

## 投影边界

controlled-flow 围栏负责可执行语义，围栏外 Markdown 负责给人阅读。Domain 主文件提供概览和公开 Interface 声明；同目录的其余 Markdown 每个都是一个内部设计页签，并在阅读界面中包含其所实现的 Interface。Environment 投影不套「设计包含接口」的 UI 嵌套。

概览投影只向阅读表面提供简介及可选测试说明；过程历史不属于项目概览。

## 设计索引

设计文档标题取首个一级标题；`实现 Interface：...` 形成公开 Interface 到设计文件的显式映射，`实现文件：...` 形成设计到源码的覆盖关系。Interface 实现文件排在辅助设计文件之前，但文件内容保持普通 Markdown，不被转换成另一套执行 IR。

`实现 Interface` 与 `实现文件` 是编译元数据。DocsPanel 不把原始行混入正文：前者投影为可跳转的 Interface 按钮，后者投影为源码归属信息；其余 Markdown 原样交给阅读表面。`认领 Interface` 不再作为 `实现 Interface` 的别名。

源码归属投影同时读取每个已解析实现文件的实际行数，并输出 `{ path, lineCount }`。同一 owner 的源码必须按 `lineCount` 降序排列；行数相同时按路径稳定排序。行数由 Backend 对磁盘上的真实文件计算，UI 不自行读取源码或估算行数。

## 内部设计读取

Domain 源码仅来自内部设计。历史 view.md 保留为链接页，不充当源码 owner；图形出口实现使用 sequence-flow.md。主文件的非法认领仍保留原始元数据供检测器报错，不用于展示源码。

源码认领只允许同 Environment 的 Domain 自身目录或 shared；工程根 app 不进入源码树。

## 说明分段

每个 Interface 的步骤与 segmentation 在 Backend 一起交付。旧 pseudo 文本仅由 Backend 读取适配为步骤；Documents 不再解析 pseudo 或重算分组。分组错误保留在 segmentation.errors，阅读界面明确显示而不是隐藏步骤。

## 内部设计描述投影

loadWorkspaceDocs为每份内部设计提供reading：无标题intro与按Markdown标题层级组织的sections（title、markdown、children）。标题与实现元数据不进入intro。内部设计直接使用无标题正文；`简要描述` 不再被隐藏或视为简介标记。独立「伪代码」章节仍由方法阅读界面解析，从描述投影去除。围栏内的标题行保留为代码；跨段Markdown引用定义在分段后仍有效。描述结构是文档读取投影，不改变FlowIR、Interface体或源码归属。FileRules要求每份内部设计存在非空开头简述。

## Environment 简介段

overviewSections 按基础与依赖、外部沟通、Domain 职责三级标题提取三个正文，供依赖、通信、分工 Tab 展示。旧文档未分段时正文保留在依赖中，不猜测通信与职责。

## 测试目录投影

项目快照提供 testTree，按项目、Environment、Domain、Interface 组织全部已有测试声明。测试来自解析的 phases 与正式 Verification 表；无测试的 Domain 和 Interface 也保留节点。目录递归统计 passed/total，不从缺少记录推断通过。叶保存来源、输入、预期、说明与状态；已有文档验证不是实时执行结果。

overviewSections 从 Domain 主文件的 `## 维护状态` 提取维护状态段；围栏内标题不作为分隔。

## 单一文档解析实现

loadWorkspaceDocs.cjs 是 Project/Environment/Domain 文档阅读模型的运行时实现；其输入包含 Workspace 预先提供的文件归属与 Compiler 结果，不从内部动态调用 FileRules 或 Compiler。parseDocParts.ts 只维护静态数据契约，不保留另一份解析器。Project 与 Interface 的 Phase 分段共享一个算法，只有标题层级、注释过滤规则不同。


## 类型定义预览

`parseTypeDoc.ts` 与 `typeRefs.ts` 提供定义解析及文档标记切分。字段表解析保留 Markdown 转义的联合类型竖线（\|）作为单元格内容，不将其误作列分隔。前端悬停预览和浮动窗口定义共享同一解析结果与三列样式；正文悬停显示临时预览，点击关闭该预览并定位浮动窗口中的定义。
