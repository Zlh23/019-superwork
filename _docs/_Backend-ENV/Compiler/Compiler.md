# Domain Compiler


## 简介

Compiler 负责解析与编译设计语义、调用关系和事件，并从同一编译结果生成 StageMap 与 Control Flow 的逻辑模型。调用位置、执行步骤和语义行身份属于不同身份契约；当前序列行 ID 仍由投影顺序编号，不能据此宣称跨文档编辑稳定。Compiler 不负责项目发现、文件读取、文档阅读模型组装或协议适配。

## 维护状态

每次请求独立持有 source、FlowIR、CallStructure、errors 与 warnings；不维护跨请求业务状态。文档模型由 ProjectDocuments / Workspace 持有，不属于 Compiler 请求上下文。

## to do

大文件职责与重复逻辑待逐项审计，当前证据与审计边界见 [COMPILER-SIZE-01](../../__Problem-Audit.md)。

## 历史

（暂无）

## 边界

负责流程语法解析、名称解析、严格检测、CallStructure 与逻辑流程投影；不负责文件发现、项目快照编排、文档阅读面板或 SVG 几何。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

职责导航：语法与名称解析见[语法解析](./syntax-resolution.md)，调用身份见[调用结构](./call-structure.md)，规则见[语义校验](./semantic-validation.md)，组合顺序见[编译管线](./compile-pipeline.md)，共享响应字段以[Backend Environment Types](../types.md)为准，Compiler 独有类型索引见[Compiler Types](./types.md)，逻辑输出见[流程投影](./flow-projection.md)。

### 目标与不变量

- docs 是唯一语义源，FlowIR 是其编译结果，不存在 graph/Mermaid 影子语义。
- Compiler 只消费 ProjectDocuments 装配的 controlled-flow source；Markdown Pending 语法只由 ProjectDocuments 识别，Compiler 仅解析显式 `pending-design` 标记。
- 编译结果不依赖当前 Stage、折叠状态或其它 UI ViewState。
- 检测器拒绝歧义；后续 emit、layout 和组件不得替文档补语义。
- 即使失败，也要保留足够的 source 与 diagnostics 定位文档位置。

### 内部模型

一次请求持有 `controlled-flow source → parsed declarations → resolved FlowIR → CallStructure`；文档阅读模型与项目快照由 Workspace 持有。需要图表时，Workspace 使用 Compiler 的投影入口生成 StageMap 或 Control Flow 逻辑数据。callSite / step 身份不等于消息、决策等序列行身份；行身份契约及批注稳定性问题见 [Problem Audit](../../__Problem-Audit.md)。
每次 Interface 调用拥有独立 callSite 身份；Interface 声明、Event 绑定、Type 和 Bridge 分属不同索引，不靠名称猜归属。

### 执行管线

1. 接收 Workspace 装配好的 controlled-flow source，不扫描文件系统。
2. parse 建立语法与声明索引；resolve 闭合引用和跨 ENV Message。
3. 构建 CallStructure 与 sequenceOps 所需的调用位置身份；它不自动提供稳定的序列行或批注目标身份。
4. validatePlanIR 和结构 judge 检查返回值、孤立 Interface、分支、入口与变量时间轴。
5. `compileFlow()` 返回 FlowIR 与流程 diagnostics；Compiler 的 `project(ir, viewState)` 按当前阅读选择从同一 IR 生成 FlowViewModel。

### 策略与约束

各阶段单向传递，不允许文档面板反向修改 FlowIR，也不允许 renderer 参与语义判定。读取错误、语法错误、引用错误和产品警告必须分类保留；不能用空成功掩盖失败。

### Interface 落地

Compiler 的跨 Domain 入口有明确分工：`compileFlow.cjs` 提供 `compileFlow(source)`、已编译流程校验和 Interface 阅读模型；`flow/project.ts` 提供 `project(ir, viewState) → FlowViewModel`。Workspace 可调用这两个受支持入口，不得导入 `flow/internal/`。文件读取、完整文档规则校验及 ProjectSnapshot 由 Workspace 负责。内部实现可以调整，但不能形成额外 Domain 或循环调用。

`project()` 只消费 FlowIR 与阅读选择。L3 只裁剪可见范围，不改变文档定义的调用顺序；服务端生成完整 FlowViewModel 与 executionTree，前端只消费。
