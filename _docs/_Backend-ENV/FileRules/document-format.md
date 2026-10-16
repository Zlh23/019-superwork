# 文档格式与内容归属

正式设计按对象归属组织；每个文件都提供可检查的格式和实现映射。

## 目录结构

```text
_docs/
  __Project.md
  __Architecture.md
  _Backend-ENV/FileRules/  文件规则唯一来源
  _<Environment>/
    _<Environment>.md
    types.md
    <Domain>/
      <Domain>.md
      types.md
      <design-unit>.md
  test/
```

`__Project.md` 声明 Environment、Bridge 与 Stage；`__Architecture.md` 记录跨 Domain 的单向依赖；FileRules 的 `controlled-flow.md` 定义 controlled-flow 语言。Environment、Domain 和测试知识必须归入自己的目录，不能回填到项目总览。

## Environment 文件

Environment 可以是软件运行环境，也可以是 Agent 协作环境。两者的主文件都包含：

1. 一级标题与简介。简介按三级标题固定分为“基础与依赖”“外部沟通”“Domain 职责”三部分。
2. 基础与依赖说明运行环境、实际依赖和采用的框架；外部沟通说明与其他 Environment、人类及外部系统的入口、载荷和边界；Domain 职责用简短表格逐项说明。生命周期与故障细节归入对应 Domain 契约，简介只保留理解边界所需的信息。
3. controlled-flow 中的 Domain、Event 与公开 Interface 声明。
4. Environment 级验证证据。

Environment 文件不展开 Domain 的内部算法，也不代替 Domain 实现 Interface。Agent Environment
必须明确它负责的协作判断、预期使用的 Skill 和评估证据；它不能伪装成 Backend 运行时代码。

## 概览简介（Project / Environment / Domain）

概览只显示简介正文，不提供待办或历史标签栏。`## 简介` 描述对象、职责和边界。评审与反馈使用 Review；分布图独立承担子对象导航。

项目与 Domain 概览不维护待办或历史章节；可复现测试契约只维护在 `_docs/test/` 与 Environment 自动化测试中。

## Domain 主文件

`<Domain>/<Domain>.md` 固定包含：

1. `# Domain <Name>`。
2. 概览：`## 简介`。
3. 不得声明 `实现文件：`；集合出口和框架页面实现也必须由真实内部设计认领；源码路径只可位于所属 Domain 或 shared。工程根薄路由清单由源码规则独立检查。
4. `## 实现契约`，记录整个 Domain 共享的不变量、模型、管线和策略。

Domain 主文件只回答“这个 Domain 是什么、整体如何成立”，不包含 controlled-flow、Interface 体或伪代码。它不是源码 owner，也不能实现公开 Interface。源码归属缺失必须暴露为错误。公开 Interface 的声明只在 Environment 主文件。

## 内部设计文件

Domain 目录中除主文件和 `types.md` 外的 Markdown，每份对应一个真实设计单位。格式为：

1. 一级标题：直接使用能力或机制名称。
2. 可选 `实现 Interface：`：只有真正兑现公开 Interface 的文件才写，签名必须与声明完全一致。
3. 有实际实现的设计，其实现载体二选一：软件设计使用 `实现文件：` 列出所属 Environment 的 `<Environment>/src/` 文件；Agent 设计使用
   `实现 Skill：` 声明承担该设计的 Skill 名称。Skill 的职责与工作约定必须在正文中完整定义，
   不能用“待创建”代替设计。
   纯描述规则或辅助约束、不实现 Interface 的文件可不声明实现载体；不得为满足格式虚构源码或公开入口。
4. Aspect 不要求额外简介或无标题开头简述；元数据之后可直接写 Feature。既有简介保留在原始文档中，不进入 Aspect 阅读卡片。
5. 用二级标题组织 Feature，例如“请求一致性”“合并规则”“碰撞约束”；更低级标题表达嵌套 Feature。Aspect 文档阅读区只显示原有可独立展开／收起的 Feature 卡片，不显示简介，也不增加可见的 Feature 标签。伪代码在 Control Flow 容器左侧展示。
6. `## 伪代码`：实现公开 Interface 时必须出现。代码块先写本文件实现的 Interface 签名，再缩进写完整体；实现多个 Interface 时在同一代码块内并列多个签名。纯辅助约束文件可以省略。

公开 Interface 由内部设计文件声明并包含（`实现 Interface：`）；阅读界面上 Interface 挂在该设计之下，而不是与设计并列的另一导航层。Environment 文档不使用这套嵌套。一个公开 Interface 必须对应恰好一份实现设计。辅助机制文件不声明 Interface 对应关系，也不发明新的公开入口。

内部设计伪代码中的每一条 Interface 体语句，行尾必须写 ` : <文件名>`。这里只允许 basename，例如 `: EnvironmentPanel.tsx`，不得写目录；该文件必须由当前内部设计通过 `实现文件` 认领。同一设计若包含两个同名源码文件，检测器必须拒绝，因为仅凭文件名无法稳定连接。编译器把文件名解析为步骤归属元数据，不让它进入调用、Message、switch 或返回值语义。

## Type 与测试文件

`types.md` 只定义本层使用的数据类型、字段和语义，不写流程。每个类型使用独立的 `## TypeName` 标题，禁止多个名称共用标题。结构体必须列出字段、类型、可选性和含义，内嵌结构与不同结果分支明确说明；空结构明确写 `{}`。不能以算法、流程或字段名串列代替数据形状。现有标量、枚举和联合别名明确标注类别，不伪造包装字段。阅读卡片标题只显示一次，正文去掉同名首标题。`_docs/test/` 保存面向产品契约的验证场景；`<Environment>/test/` 保存自动化测试代码。自动化测试不得放进任何 `src/`，也不通过 `实现文件` 参与源码归属；测试规则不混入内部设计正文。

## 内容归属

- 跨 Environment 的目标和 Stage：Project。
- 跨 Domain 的依赖方向：Architecture。
- 可执行语法：Controlled-Flow Spec。
- Domain 整体责任与公开边界：Domain 主文件。
- 一个源码能力或 Agent 协作能力如何工作：内部设计文件。
- 数据形状：Type 文件。
- 可复现结果：test 文件。

## 设计完整性门禁

任何会改变系统行为、数据形状、布局、动画、错误边界或协作流程的修改，都必须先落入一个
明确的文档归属，再修改实现：

1. 跨 Environment 目标、Stage 或通信方向写入 Project / Architecture / Bridge。
2. Domain 共同不变量和总体管线写入 Domain 主文件的实现契约。
3. 单一机制如何工作写入对应内部设计文件，并声明真实实现文件。
4. 新增或改变结构化数据时同步更新所属 `types.md`。
5. 可观察行为和回归场景写入 `_docs/test/`，自动化测试代码放入所属 Environment 的 `test/`。
6. 源码布局和唯一认领遵循[源码规则](source-layout.md)。

聊天记录、提交说明、代码注释和临时记录都不是正式设计。Domain 主文件或内部设计可以用 glob 覆盖一组紧密
相关源码，但正文必须说明这组源码共同实现的机制；不能用一个宽泛路径替代设计。删除设计时
必须同时删除或迁移实现归属，禁止留下互相冲突的“当前状态”叙事。

结构检查依据[源码规则](source-layout.md)检查归属，依据本契约检查 Interface 实现映射及实现载体。如何理解用户意图、选择归属、确认文档是否完整、编排修改
和评价交付属于 Agent Environment，不能写成 Backend Compiler 的决策流程。


## 私有阶段行为认领



「实现 Stage Behavior」与「实现 Interface」分别声明私有阶段根与公开能力；两者均须有非空伪代码、唯一内部设计和源码认领。Environment 只声明 behavior，不写实现。阅读界面保留 declarationKind=stage-behavior，阶段行为页签明确标识；不得称为公开接口。


## 分布阅读界面

Project / Environment / Domain 通过分布导航选择下方内容，统计投影不要求作者重复填写 Markdown 章节；具体展示归 [Documents 分布设计](../../_UI-ENV/Documents/design-distribution.md)。

Domain 主文件使用 `## 维护状态` 声明自己拥有的运行期或协作状态、生命周期与持久化边界；无状态明确说明。该段不等于旧 `## 状态` 待办记录。UI 同时展示“简介”和“状态”两栏，状态栏只展示维护状态与已有字段。

维护状态使用编号列表逐项说明。Environment 依赖、通信使用编号详情列表，每项包含简短标题与详情；分工保留 Domain 职责表格。

## 类型引用闭环

类型支持 `{{TypeName}}`、`«TypeName»` 与正文中完整的已声明类型名称引用；字段类型中的已声明名称也属于结构依赖。类型目录合并所属 Environment 与 Domain 的 types.md；同名条目由 Environment 定义覆盖。因此跨 Domain 共享类型只在 Environment 的 `types.md` 定义，Domain 的 `types.md` 只补充本 Domain 独有类型，避免维护会被覆盖的重复定义。检查实际文档文件及类型字段依赖，定义标题和对自身的引用不算使用；没有任何引用的类型报 error，不降级 warning。未定义的显式引用报 error。

## 重构目标与实现迁移

该设计承担：定义 Project/Environment/Domain/内部设计/类型/测试文档格式及其元数据与认领要求，作为各设计写作和检查的共同契约。

### 目标契约

将新建 Annotations、ProjectInspector 设计的文档纳入统一格式、入口索引和 source ownership；以现行 FileRules 格式要求为准，区分既有机械检查与尚需实现的检查，不由本卡削弱要求。给一级标题、伪代码认领/同名歧义规则加直接断言；Layout/Gateway 的接入说明仍归其内部设计，Domain 主文档只声明职责和公开契约。

### 审查基线与实现差距

内部设计一级标题、逐行伪代码 basename 认领与同名歧义规则已由 `validateDocumentRules.cjs` 机械检查，并已有对应直接测试（正/负各例，见「机械检查覆盖」）。Domain 主文件必须具有来源认领且按格式被 ProjectDocuments/FileRules 处理。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 机械检查覆盖

区分既有机械检查与仅为书面格式/人工验收：不因语法可解析就臆造必须拒绝规则，也不静默放宽已有检查。以下诊断由 `validateDocumentRules.cjs` 逐项产生，并有可定位的直接测试（合法 fixture 通过 + 单一 mutation 触发对应诊断，基线对每类诊断均为 0）：

- 内部设计缺少一级标题：`内部设计缺少一级标题`。
- 逐行伪代码引用未认领文件名：`第 N 行引用未认领文件「…」`。
- 逐行伪代码行尾缺 basename：`第 N 行缺少实现文件名`。
- 同一 owner 认领两个同 basename 文件导致逐行映射歧义：`文件名「…」不唯一，逐行伪代码无法消歧`。

Environment 简介三段结构、禁自指措辞、禁 `## 简要描述` 标题、分布阅读界面与维护状态等属于书面格式/人工验收，机械检查不因其可解析而拒绝，也不降级为机械拒绝规则。

### 新设计入口与归属落点

新建 Annotations、ProjectInspector 设计的文档按本统一格式书写，进入各自 Environment 的入口索引与 source ownership。其源码归属落在对应内部设计（Annotations 归 annotation-workflow.md，ProjectInspector 归 inspection-surface.md），当前为计划认领、磁盘文件尚未创建，与 validator 报告的 14 个 pending-source 缺文件诊断一致；Layout/Gateway 的接入说明仍归其各自内部设计，不由本卡接管。

### 依赖与责任

结构 主 Agent 的 Domain 设计 确认 Review 拆分/退役及新 Domain 内部设计归属，Layout/Gateway 保持现行归属；现行硬规则不由本卡重定；只有实现边界不清时由主 Agent核实。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

新旧文档模板与目录图一致；格式检查只按已确认规则拒绝；对应正/负测试非空且可定位。运行 Backend FileRules/documentation tests 与 typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 未存在实现文件的声明

软件内部设计的“实现文件”可以包含尚未创建的合法目标路径。该声明是计划认领，不是假造实现完成；文件存在性独立记录为 pending/已存在。Domain 主文件仍不得认领源码，所属 Environment/Domain 与唯一 owner 规则保持。

文档先于实现，因此规划阶段允许出现明确登记的缺文件诊断。现阶段保留检查器报错；主 Agent记录允许的 pending 路径与其诊断，而不是要求文档必须先撤掉认领才可继续规划。其他结构/接口/语义错误仍逐项处理。

## 动态源码变更计划

正式内部设计既描述目标机制，也保存尚未执行和正在执行的文件变更意图；它可以作为计划书驱动实现。计划与磁盘现状同时保留，文档不必等代码完成后才更新。

内部设计使用 `## 源码变更计划` 章节登记自己的文件变更。现有“实现文件”仍表达当前或目标源码的唯一认领；变更意图另行记录，不能用待删除标记解除当前 owner，也不能把移动源路径认领到目标 Domain。

每个条目至少具有稳定 id、action、status、path 和 reason。移动额外具有 target 与 targetDesign；涉及公开调用或退役时记录 dependsOn 与 verification。推荐在 `source-changes` 围栏中保存以下结构；这不是 Controlled Flow 语法，不生成 Stage/Event/Call。

```yaml
- id: example-move
  action: move
  status: pending
  path: <当前脚本路径>
  target: <移动后的路径>
  targetDesign: <目标内部设计的仓库相对路径>
  reason: <为什么移动>
  dependsOn: [<前置内部设计或条目 id>]
  verification: [<引用/归属/行为验证>]
```

`action` 为 keep、create、modify、deprecate、delete 或 move。deprecate 表示不再想采用/保留的实现方向或拟弃用能力，但不自动等于立即删除；delete 才表达待执行删除，仍需核对消费者和替代条件。move 指定完整源/目标路径及目标设计，不靠 basename 推断。

`status` 为 pending、in-progress、completed、blocked 或 cancelled。动作表示要做什么，状态表示做到哪一步，文件是否存在与测试是否通过分别保存。pending 不等于正在运行；标记 delete/move 也不等于磁盘文件已经删除/移动。执行后的差异、验证和结论回写该条目，不删除记录冒充一直无问题。

2026-10-14 紧急实现：ProjectDocuments 已解析 source-changes；FileRules 已检查字段、路径归属、移动目标和完成状态；UI 已展示动作与状态。解析和展示不会执行文件操作，实际执行及结果回写由后续任务负责。

### 交付记录（2026-10-14）

Cursor case `d87f4192-09cd-4297-9881-6fd520ad53c4` 完成并经主 Agent独立接受。新增四类直接 validator 场景：内部设计缺少一级标题、逐行引用未认领 basename、逐行缺少 basename、同一 owner 的重复 basename 歧义；重复名用两个真实临时源码文件触发。文档明确区分已机械检查与书面/人工验收格式，并标注 Annotations/ProjectInspector 设计入口及计划源码归属。未改生产源码或其他 Domain。

验证（均退出码 0）：`npm --prefix "Backend ENV" test`（200/200）、Backend typecheck、`git diff --check`。实时文档校验：`ok=false`，14 条预期 pending-source 缺文件错误、0 条其他错误、7 条 warning；不是 Validate 成功。
