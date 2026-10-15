# 分布

实现文件：`UI ENV/src/Documents/components/DomainDesignDistribution.tsx`

分布图作为三层阅读导航，替代 Environment、Domain、内部设计文件的横排名称标签：Project 分布切换 Environment，Environment 分布切换 Domain，Domain 分布切换内部设计。图例名称是 tab，点击控制下方内容并向 Context 提交原有 Focus；选中项高亮。概览只显示简介正文，分布导航控制子对象页面。Domain 按内部设计统计，主文件不认领源码；所有文件与行数仅从内部设计汇总；Environment 按 Domain 统计，Project 按 Environment 统计。逐层合并 Backend resolvedImplementationFileStats，按真实路径去重，保留后缀多选与行数/文件数比例图。导航不展示源码文件明细，名称列表一侧显示统计总量；无源码的设计保留零值，不虚构文件。

## 后缀筛选

名称列表上方展示当前统计范围源码出现的全部文件后缀，并支持独立多选。首次进入时默认全选；取消某个后缀后，该后缀文件同时退出内圆行数和外弧文件数统计。重新选择后立即恢复。没有后缀的文件统一显示为“无后缀”。筛选只影响当前统计投影，不修改源码归属、文档内容或其他 Domain 的选择。

## 比例契约

- 内圆扇区角度按各内部设计认领源码的总行数比例分配。
- 外层独立圆弧按各内部设计认领源码文件数比例分配；弧度不可因对齐或避让被裁剪。
- 外弧中心与同色内圆扇区中心对齐；冲突时移到更外同心半径，不缩短或覆盖。
- 总量为零使用空态，不伪造比例。

## 内部文档配色

固定顺序为 `#38bdf8`、`#a78bfa`、`#34d399`、`#f59e0b`、`#fb7185`、`#22d3ee`、`#c084fc`、`#84cc16`、`#f97316`、`#60a5fa`、`#e879f9`、`#2dd4bf`。每个 Domain 按 `domain.documents` 稳定顺序从第一色开始；统计图、图例和内部设计页签共享颜色。

## 伪代码

```pseudo
renderDesignDistribution()
  $ 枚举全部源码后缀，维护本 Domain 的多选筛选状态 : DomainDesignDistribution.tsx
  $ 仅汇总已选后缀下每组子对象的源码总行数与文件数 : DomainDesignDistribution.tsx
  $ 内圆按行数比例，外弧按文件数比例，并对齐各自中心 : DomainDesignDistribution.tsx
```

## 导航契约

三层导航共用 DesignDistribution；数据仍来自后端快照的归属与行数，不在 UI 推导新的归属。所有组均可选择；后缀筛选只改变统计，不改变可选名称或 Context Focus。沿用名称身份及 data-env/domain/internal-file，图表或批注导航后同步高亮。源码文件列表只在内部设计正文的源码区查看；键盘方向键及 Home/End 可以切换选项。导航使用紧凑高度，名称列表可滚动，不能占满下面的文档。项目概览不再重复放置一份 Environment 分布。

## 圆盘显示

内圆使用 SVG 扇区代替 CSS conic-gradient，由浏览器对矢量斜边抗锯齿。各扇区按中心角轻微向外偏移，选中扇区略多偏移；不裁短扇区角度，保留真实行数比例。满圆使用 circle，零总量为空圆。内圆及外弧共享导航 activeId：选中项全不透明并提亮，其余项降低不透明度；未有合法选中项时保持全部正常显示。高亮不改变统计、归属和角度。

## 导航布局

圆盘独占左侧；右侧上方是名称、文件／行数总量和可换行的后缀筛选，下方是可选择的名称列表。信息栏不横跨圆盘，整体高度取圆盘与右侧内容高度的较大值，不将信息栏高度叠加到圆盘上。名称列表继续限高滚动，较窄空间允许信息栏和名称自然换行。三层分布采用相同布局。

## 名称页签与内容共用框体

Environment、Domain、内部设计各自使用一个统一框体，导航与其下方正文共用背景和外边界。圆盘和筛选融入框体顶部，名称页签直接骑在正文顶边，不另套选择框。名称单行排列，过多时横向滚动，不显示会隔开页签与正文的滚动条；选中页签底边开放，与正文同色连通，顶部用所属颜色强调。未选中页签有较暗表面和完整边界。页签只显示名称与状态；统计放在上方信息栏，总量后留出间距，显示当前选中项名称及其行数、文件数。选中项统计随切换与后缀筛选同步更新，不在未选中页签重复展示。保留名称身份、键盘切换、Focus 和筛选行为。简介仍直接显示。

## 紧凑高度

三层顶部导航统一压紧纵向留白：圆盘显示尺寸为 60px，顶侧内距 4px，统计与页签间距 3px，页签上下内距 4px。统计文字保持原字号，后缀筛选可换行，内容不得裁切；选中页签仍与正文无缝连接。

## 多行标签栏

标签宽度超过可用空间时自动换行，所有标签均可点选，不使用隐藏滚动条裁切。按原声明顺序与宿主宽度确定各行；选中标签所在整行置于最下方，贴合正文，其余行保持顺序。调整宽度重新分行；选择不改变原始分行依据。键盘导航按声明顺序定位标签。

分布标签不显示任何测试状态点或测试状态文字；测试结果统一展示在浮动汇总的测试目录中。

## 层级标记

标签前彩色标记按层级区分：Environment 五角星、Domain 正方形、内部设计圆形；原配色与选中逻辑保持不变。形状只表达对象层级，不表达测试结果。

## 重构目标与实现迁移

该设计承担：呈现 Environment/Domain/内部设计的源码行数与文件分布，维护筛选/键盘交互并请求 Context 导航。

### 目标契约

作为正式文档设计发现/分发视图，明确 Domain/设计入口的来源和与新 ProjectInspector 的目录/检查信息边界；去除确实已禁用的状态路径或恢复其正式职责（依据 source/docs current consumer）；把共享 Type 放在 Documents public/type contract，而非兄弟组件实现；覆盖筛选、键盘、SVG 缩放/避让与 Focus。

### 审查基线与实现差距（历史基线，2026-10-14）

三层导航、筛选、SVG 比例/避让、键盘和 Focus 场景没有对应测试；禁用测试状态点后组件仍接收 status 参数并保留样式；分布组件从兄弟组件实现文件导入类型。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 本轮实现变更（2026-10-15）

- **DTO 边界**：`DomainDesignDistribution` 从 `@/shared/bridge/appBridge` 导入 `EnvDomain`，不再从 EnvironmentPanel 组件实现导入。
- **纯函数提取**：将筛选、几何计算、键盘解析提取为导出纯函数（`computeItems`、`computeDistributionGeometry`、`resolveTabNavigation`、`fileSuffix`），使核心行为可无 DOM 直接测试。
- **去重修复**：`domainDistributionGroups` 对 `resolvedImplementationFileStats` 调用 `uniqueStats`，消除重复路径导致的行数虚增。
- **行为测试覆盖**：新增 6 项纯函数测试验证筛选计数、扇区角度总和 360、外弧跨度按文件数比例且不被裁剪、键盘键位映射（ArrowRight/Down、ArrowLeft/Up、Home、End、无关键）、后缀解析、无测试状态标记类/文本。

### 测试覆盖（实际验证）

- 路径去重（duplicate resolved stats）
- 选中项高亮 vs 其他项降透明度（opacity 1 vs 0.35）
- 后缀筛选按钮渲染（aria-pressed, .tsx/.py/.txt）
- tablist 结构（role="tablist", aria-orientation）
- SVG viewBox 与 shape-rendering="geometricPrecision"
- 计划 badge（pending source changes）
- 零总量空态（"暂无分布"）
- Environment/Project 层级聚合去重
- **computeItems 按后缀筛选并更新 line/file/pending 计数**
- **computeDistributionGeometry 扇区角度总和 360（按行数比例）**
- **computeDistributionGeometry 外弧跨度总和 336（按文件数比例，不被裁剪）**
- **resolveTabNavigation 键位映射（ArrowRight/Down、ArrowLeft/Up、Home、End、Enter/Esc 无操作）**
- **fileSuffix 后缀提取（大小写、无后缀）**
- **无测试状态标记类/文本（doc-tab-status、is-passed、is-failed、is-pending）**

注：`documents.css` 中遗留 `.distribution-navigation .doc-tab-status` 选择器属于 U-06，本组件不输出该类名，U-05 不编辑该 CSS。

**主 Agent 验证（2026-10-15）：** `designDistribution.test.mjs` 17/17、UI `npm run typecheck`、U-05 源文件/测试定向 ESLint 与 `git diff --check` 均通过。未运行 UI 全套、build、文档 validator 或浏览器验收；纯函数键位映射不代表浏览器焦点行为已验收。遗留 `.doc-tab-status` CSS 规则仍在 U-06 所有的 `documents.css`，本轮未编辑该文件；分布组件自身不输出测试状态标记。

### 依赖与责任

主 Agent 的 Domain 设计 Documents / ProjectInspector information ownership；与 ProjectInspector 链接正式入口，不把检查面板状态搬入 Documents。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

三层路径和键盘可操作性经组件测试；源码/设计入口的链接可解析；禁用状态无死参数/样式；UI typecheck/test/lint 通过。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 源码实施进度与虚线 pending

源码实施进度独立于测试 pass/fail/pending，也不表示 Agent 是否正在运行。合法声明但未创建的目标文件显示 pending；其进度条待实现段使用虚线，并有“待实现/pending”的文字或可访问说明，不能仅靠颜色或把未知值显示为完成。

已存在文件的行数/分布继续用真实数据；未创建文件不伪造行数，不用 0 行混同空文件。计划文件数与已存在文件数分别表达，存在性不等同于功能测试通过。未匹配 glob 是待展开模式，数量未知时显示 pending，不编造百分比。

数据来自正式认领及 Backend 阅读投影，设计即使没有已存在文件也保留导航与 pending 进度。DomainDesignDistribution 已分别汇总真实行数与 pending 认领，在各层导航显示 pending 和虚线进度；数据契约与 [文档投影](../../_Backend-ENV/ProjectDocuments/document-projection.md)、App Bridge 和 [源码树](source-tree.md)闭合字段与行为。现阶段报错可见，不能因 pending 就隐藏诊断。

## 计划动作与实施状态

设计/Domain 进度可来自其文件变更条目的状态：计划新增、修改、拟弃用、删除与移动均参与计划阅读。pending 用虚线表达，动作使用文字或可访问标签；真实文件数/行数与待执行条目数分别展示，不能靠删文件来增加“完成”比例。

计划动作、实施状态、文件存在性、测试结果为不同维度。未来计算任何汇总完成率须有明确条目总数、实际结果和当前/目标统计口径；未确定口径时只显示数量与状态，不虚构百分比。

## 本轮两项能力的实际实现

已实现 pending 源码认领与动态文件计划的读取/校验/呈现，不执行项目整体重构，也不实际移动/删除已登记脚本。sourceClaims 保留 path、existing/pending、file/pattern 和真实行数或 null；sourceChanges 保留动作、执行状态、源/目标与原因，解析错误仍可读。界面按 pending 使用虚线，动作与状态分别展示。

缺文件诊断仍在 errors，Validate 仍如实失败；只有后端按已登记 pending 认领精确匹配的 pendingSourceErrors 不阻断文档规划期间的 Control Flow/StageMap 查看，其余错误继续阻断。实际文件/归属冲突仍是错误；没有创建占位文件来消除诊断。
