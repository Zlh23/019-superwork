# 文档格式与内容归属

正式设计按对象归属组织，已完成的文件提供可检查的格式和实现映射；未确定部分遵循 [Pending](pending.md)。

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

概览只显示简介正文，不提供简介、To-Do、历史标签栏或标签内容框。`## 简介` 描述对象、职责和边界。未完成设计使用 Pending，评审与反馈使用 Review；分布图独立承担子对象导航。

正式标题使用 `## to do`、`## 历史`；`## 状态` 不再作为 to do 的别名。测试契约继续由 `_docs/test/` 与验证记录维护。

## Domain 主文件

`<Domain>/<Domain>.md` 固定包含：

1. `# Domain <Name>`。
2. 概览：`## 简介`，不要求 To-Do 或历史段。
3. 不得声明 `实现文件：`；集合出口和框架页面实现也必须由真实内部设计认领；源码路径只可位于所属 Domain 或 shared。工程根薄路由清单由源码规则独立检查。
4. `## 实现契约`，记录整个 Domain 共享的不变量、模型、管线和策略。

Domain 主文件只回答“这个 Domain 是什么、整体如何成立”，不包含 controlled-flow、Interface 体或伪代码。它不是源码 owner，也不能实现公开 Interface。没有内部设计或仍处于 Pending 时也不豁免；源码归属缺失必须暴露为错误。公开 Interface 的声明只在 Environment 主文件。

## 内部设计文件

Domain 目录中除主文件和 `types.md` 外的 Markdown，每份对应一个真实设计单位。格式为：

1. 一级标题：直接使用能力或机制名称。
2. 可选 `实现 Interface：`：只有真正兑现公开 Interface 的文件才写，签名必须与声明完全一致。
3. 有实际实现的设计，其实现载体二选一：软件设计使用 `实现文件：` 列出所属 Environment 的 `<Environment>/src/` 文件；Agent 设计使用
   `实现 Skill：` 声明承担该设计的 Skill 名称。Skill 的职责与工作约定必须在正文中完整定义，
   不能用“待创建”代替设计。
   纯描述规则或辅助约束、不实现 Interface 的文件可不声明实现载体；不得为满足格式虚构源码或公开入口。
4. 元数据之后直接写无标题的简述，陈述职责和边界，不使用“本文件描述”“本文规定”等自指措辞；不得使用 `## 简要描述` 标题。
5. 后续用二级标题组织设计主题，例如“请求一致性”“合并规则”“碰撞约束”；更低级标题表达嵌套主题。内部设计阅读界面将每个主题显示为可独立展开／收起的标题卡片；开头简述常显、不带标题。伪代码仍在方法区域展示，不重复放进描述卡片。
6. `## 伪代码`：实现公开 Interface 时必须出现。代码块先写本文件实现的 Interface 签名，再缩进写完整体；实现多个 Interface 时在同一代码块内并列多个签名。纯辅助约束文件可以省略。

公开 Interface 由内部设计文件声明并包含（`实现 Interface：`）；阅读界面上 Interface 挂在该设计之下，而不是与设计并列的另一导航层。Environment 文档不使用这套嵌套。一个公开 Interface 必须对应恰好一份实现设计。辅助机制文件不声明 Interface 对应关系，也不发明新的公开入口。

内部设计伪代码中的每一条 Interface 体语句，行尾必须写 ` : <文件名>`。这里只允许 basename，例如 `: EnvironmentPanel.tsx`，不得写目录；该文件必须由当前内部设计通过 `实现文件` 认领。同一设计若包含两个同名源码文件，检测器必须拒绝，因为仅凭文件名无法稳定连接。编译器把文件名解析为步骤归属元数据，不让它进入调用、Message、switch 或返回值语义。

## Type 与测试文件

`types.md` 只定义本层使用的数据类型、字段和语义，不写流程。每个类型使用独立的 `## TypeName` 标题，禁止多个名称共用标题。结构体必须列出字段、类型、可选性和含义，内嵌结构与不同结果分支明确说明；空结构明确写 `{}`。不能以算法、流程或字段名串列代替数据形状。现有标量、枚举和联合别名明确标注类别，不伪造包装字段；未确认的结构使用 Pending 并说明缺失项。阅读卡片标题只显示一次，正文去掉同名首标题。`_docs/test/` 保存面向产品契约的验证场景；`<Environment>/test/` 保存自动化测试代码。自动化测试不得放进任何 `src/`，也不通过 `实现文件` 参与源码归属；测试规则不混入内部设计正文。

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
5. 可观察行为和回归场景写入 `_docs/test/`；完成后只把证据摘要写入 Progress。
6. 源码布局和唯一认领遵循[源码规则](source-layout.md)。

聊天记录、提交说明、代码注释和 Progress 都不是正式设计。Domain 主文件或内部设计可以用 glob 覆盖一组紧密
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

类型支持 `{{TypeName}}`、`«TypeName»` 与正文中完整的已声明类型名称引用；字段类型中的已声明名称也属于结构依赖。类型目录合并所属 Environment 与 Domain 的 types.md；同名条目由 Environment 定义覆盖。因此跨 Domain 共享类型只在 Environment 的 `types.md` 定义，Domain 的 `types.md` 只补充本 Domain 独有类型，避免维护会被覆盖的重复定义。检查实际文档文件及类型字段依赖，定义标题和对自身的引用不算使用；没有任何引用的类型报 error，不降级 warning。Pending 引用不作为已闭合使用依据。未定义的显式引用报 error。
