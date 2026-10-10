# 项目文档契约

实现文件：`Backend ENV/src/Compiler/docs/validateWorkspaceDocs.cjs`、`Backend ENV/src/Compiler/docs/sourceOwnership.cjs`

## 简要描述

`docs/` 是 Compiler 的输入，也是人阅读项目设计的唯一事实来源。本契约规定文件职责与最小格式；具体文件只记录所属对象的事实，不重复解释本契约。

## 目录结构

```text
docs/
  __Project.md
  __Architecture.md
  __Controlled-Flow-Spec.md
  _<Environment>/
    _<Environment>.md
    types.md
    <Domain>/
      <Domain>.md
      types.md
      <design-unit>.md
  test/
```

`__Project.md` 声明 Environment、Bridge 与 Stage；`__Architecture.md` 记录跨 Domain 的单向依赖；`__Controlled-Flow-Spec.md` 只定义 controlled-flow 语言。Environment、Domain 和测试知识必须归入自己的目录，不能回填到项目总览。

## Environment 文件

Environment 可以是软件运行环境，也可以是 Agent 协作环境。两者的主文件都包含：

1. 一级标题与运行时简介。
2. 组成、通信边界、状态生命周期和故障边界。
3. controlled-flow 中的 Domain、Event 与公开 Interface 声明。
4. Environment 级验证证据。

Environment 文件不展开 Domain 的内部算法，也不代替 Domain 实现 Interface。Agent Environment
必须明确它负责的协作判断、预期使用的 Skill 和评估证据；它不能伪装成 Backend 运行时代码。

## 概览四段 Type（Project / Environment / Domain）

凡进入「概览」读面的文档，UI 以与 Type 相同的 DocTabs 切换四项；概览四项在内容框**左侧竖排**（`orientation=side`），不是顶栏横排：

1. `## 简介`：对象是什么、职责与边界要点。
2. `## to do`：当前未完成项、下一步。
3. `## 历史`：已发生的重要变更摘要。
4. **测试**：第四个 Type；主内容来自 `docs/test/` / Verification 表（PhaseTests），可选再写 `## 测试` 补充说明。

Project（`__Project.md` 正文）、Environment（`_<ENV>/_<ENV>.md` 正文）与 Domain 主文件概览区共用此结构。旧标题 `## 状态` 在装载时映射为 `## to do`。

## Domain 主文件

`<Domain>/<Domain>.md` 固定包含：

1. `# Domain <Name>`。
2. 概览：`## 简介`、`## to do`、`## 历史`（测试 Type 由测试表注入）。
3. 可选 `实现文件：`，认领属于整个 Domain 的集合入口，或在没有内部设计文件时认领该 Domain 的全部源码。
4. `## 实现契约`，记录整个 Domain 共享的不变量、模型、管线和策略。

Domain 主文件只回答“这个 Domain 是什么、整体如何成立”，不包含 controlled-flow、Interface 体或伪代码。它在源码归属上可视为位置特殊的描述型内部文件，但固定不能实现公开 Interface。公开 Interface 的声明只在 Environment 主文件。

## 内部设计文件

Domain 目录中除主文件和 `types.md` 外的 Markdown，每份对应一个真实设计单位。格式为：

1. 一级标题：直接使用能力或机制名称。
2. 可选 `实现 Interface：`：只有真正兑现公开 Interface 的文件才写，签名必须与声明完全一致。
3. 实现载体二选一：软件设计使用 `实现文件：` 列出所属 Environment 的 `<Environment>/src/` 文件；Agent 设计使用
   `实现 Skill：` 声明承担该设计的 Skill 名称。Skill 的职责与工作约定必须在正文中完整定义，
   不能用“待创建”代替设计。
4. `## 简要描述`：直接陈述系统职责，不使用“本文件描述”“本文规定”等自指措辞。
5. 若干以业务或技术问题命名的章节，例如“请求一致性”“合并规则”“碰撞约束”。
6. `## 伪代码`：实现公开 Interface 时必须出现。代码块先写本文件实现的 Interface 签名，再缩进写完整体；实现多个 Interface 时在同一代码块内并列多个签名。纯辅助约束文件可以省略。

公开 Interface 由内部设计文件声明并包含（`实现 Interface：`）；读面上 Interface 挂在该设计之下，而不是与设计并列的另一导航层。Environment 文档不使用这套嵌套。一个公开 Interface 必须对应恰好一份实现设计。辅助机制文件不声明 Interface 对应关系，也不发明新的公开入口。

内部设计伪代码中的每一条 Interface 体语句，行尾必须写 ` : <文件名>`。这里只允许 basename，例如 `: EnvironmentPanel.tsx`，不得写目录；该文件必须由当前内部设计通过 `实现文件` 认领。同一设计若包含两个同名源码文件，检测器必须拒绝，因为仅凭文件名无法稳定连接。编译器把文件名解析为步骤归属元数据，不让它进入调用、Message、switch 或返回值语义。

## Type 与测试文件

`types.md` 只定义本层使用的数据类型、字段和语义，不写流程。`docs/test/` 保存面向产品契约的验证场景；`<Environment>/test/` 保存自动化测试代码。自动化测试不得放进任何 `src/`，也不通过 `实现文件` 参与源码归属；测试规则不混入内部设计正文。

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
5. 可观察行为和回归场景写入 `docs/test/`；完成后只把证据摘要写入 Progress。
6. 项目根目录不得存在公共 `src/` 源码根。每个运行时源码必须位于且仅位于一个 `<Environment>/src/` 下；Domain 主文档和内部设计只能认领自身 Environment 的源码。根 `src/`、其他 Environment 源码及无法判断 Environment 的路径全部是硬错误。
7. Environment 源码按 Domain 组织：`<Environment>/src/` 根部只放公共入口、公共 Type、集合出口和装配；内部实现必须位于 `<Environment>/src/<Domain>/`。内部设计只能认领当前 Domain 目录，不能认领根部公共源码或其他 Domain。UI 的 `src/app/**` 是唯一框架目录例外，只能由 Layout Domain 主文件认领且必须保持薄入口。

聊天记录、提交说明、代码注释和 Progress 都不是正式设计。Domain 主文件或内部设计可以用 glob 覆盖一组紧密
相关源码，但正文必须说明这组源码共同实现的机制；不能用一个宽泛路径替代设计。删除设计时
必须同时删除或迁移实现归属，禁止留下互相冲突的“当前状态”叙事。

源码归属采用唯一索引：一个 Domain 主文件或内部设计可以认领多个源码；同一真实源码只能归属一个 owner。完全相同的路径、glob 与精确路径的重叠、两个 glob 的重叠都按展开后的真实路径判重。Compiler 和检测器还必须拒绝未被 Domain 主文件或内部设计认领的 Environment 源码。除此之外只拒绝可机械判断的结构问题：缺失或重复的 Interface 对应关系、无效源码路径、
缺少实现载体和未覆盖的源码文件。如何理解用户意图、选择归属、确认文档是否完整、编排修改
和评价交付属于 Agent Environment，不能写成 Backend Compiler 的决策流程。

## Stage 覆盖提示

每个 Environment / Domain 声明的公开 Interface 都必须至少出现在一个 Stage 的可达调用树中。检测器对没有被任何 Stage 使用的 Interface 逐条产生 warning，并标明 Environment、Domain 与签名。warning 不阻断文档编译，因为它首先用于暴露产品流程设计遗漏；但项目自身的正式文档在交付时应解释或消除全部此类 warning。

修复方式必须重审 Stage 所描述的真实过程：入口、Event、跨 Environment 通信与 Domain 协作应形成因果链。禁止为了清空 warning 而在某个 Stage 中机械追加无因果关系的 Interface 调用。

### 本项目未覆盖项分类（2026-10-09，生命周期修正后）

当前有 8 条 warning；检测规则未改变。项目装载、问答读写、批注读取与导航现在通过 Update 的真实 Event 链可达，原有相关 warning 不再触发。

- **Catalog.listProjects()**：Next 首屏 ServerRender 或 GET /api/projects 的按需目录能力；责任 Catalog。发生在浏览器实例建立之前，不伪造 Start 同步调用。
- **Layout.showCatalog()**：首屏 props 到选择器的目录呈现能力；责任 Layout。当前不在生命周期调用树内，不制造调用消除 warning。
- **McpServer.servePresent()**：独立 Agent 调用 present 的 MCP 能力，不是固定 Plan 步骤。
- **McpServer.serveAnnotations()**：独立 Agent 提交批注的 MCP 能力；提交后的浏览器读取属于 Update。
- **McpServer.serveClearAnnotations()**：独立 Agent 清理批注的 MCP 能力；不新增清理 Stage。
- **McpServer.serveAnnotationSelections()**：独立 Agent 读取选择结果的 MCP 能力；不强制每次 Plan 调用。
- **Floating.runPresent()**：Start 的真实 mount 注册、End 的 unmount 清理；责任 Floating。覆盖检测当前只认 Call，不把 mount/unmount 计入，保留检测限制。
- **Annotation.runAnnotations()**：Start 的真实 mount 注册、End 的 unmount 清理；责任 Annotation。同上，不把注册改成同步调用来消除 warning。

### 生命周期投影回归

`Backend ENV/test/lib/flow/workspaceLifecycle.test.mjs` 从本项目正式文档编译，验证 Start 不含运行期消息、Update 的独立事件可达且没有 runtime 伪判断、只有关闭事件产生 End 出口、End 清理持续控制器。它检查语义产物，不以文档正文的关键词匹配代替编译验证。


## 私有阶段行为认领

「实现 Stage Behavior」与「实现 Interface」分别声明私有阶段根与公开能力；两者均须有非空伪代码、唯一内部设计和源码认领。Environment 只声明 behavior，不写实现。读面保留 declarationKind=stage-behavior，阶段行为页签明确标识；不得称为公开接口。
