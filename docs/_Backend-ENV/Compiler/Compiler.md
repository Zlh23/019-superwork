# Domain Compiler


## 简介

Compiler 负责解析与编译设计语义、调用关系、事件及稳定身份；公开入口组合 Documents、FileRules 与 Projection 的结果。文档阅读模型和几何场景不由 Compiler 内部实现。

## 维护状态

1. 每次请求独立持有 source、FlowIR、CallStructure 和文档模型。

2. 每次请求独立持有 errors 与 warnings，不维护跨请求业务状态。

## to do

无跨请求可变状态。每个请求持有独立 source、IR、errors、warnings 和文档模型。

## 历史

（暂无）

## 边界

负责组合源、解析、名称解析、严格检测和快照；不负责项目枚举、ViewState 的保存或 SVG；服务端接受阅读选择进行 L3 语义投影。

## 源码归属

源码由本 Domain 的内部设计文件分别认领；本主文件不重复列源码。

## 实现契约

### 目标与不变量

- docs 是唯一语义源，FlowIR 是其编译结果，不存在 graph/Mermaid 影子语义。
- 编译结果不依赖当前 Stage、折叠状态或其它 UI ViewState。
- 检测器拒绝歧义；后续 emit、layout 和组件不得替文档补语义。
- 即使失败，也要保留足够的 source 与 diagnostics 定位文档位置。

### 内部模型

一次编译持有 `ProjectPath → source → parsed declarations → resolved FlowIR → CallStructure → WorkspaceDocs → ProjectSnapshot`。
每次 Interface 调用拥有独立 callSite 身份；Interface 声明、Event 绑定、Type 和 Bridge 分属不同索引，不靠名称猜归属。

### 执行管线

1. 按 Project 声明顺序装配 Bridge、Environment 与 Domain 文档。
2. parse 只建立语法与声明索引；resolve 闭合引用和跨 ENV Message。
3. 构建 CallStructure 与 sequenceOps 所需稳定身份。
4. validatePlanIR 和结构 judge 检查返回值、孤立 Interface、分支、入口与变量时间轴。
5. 同源生成文档面板模型，合并所有 diagnostics 后形成 ProjectSnapshot。

### 策略与约束

各阶段单向传递，不允许文档面板反向修改 FlowIR，也不允许 renderer 参与语义判定。读取错误、语法错误、引用错误和产品警告必须分类保留；不能用空成功掩盖失败。

### Interface 落地

`loadProject()` 协调整条管线，但其公开契约只接收安全的 ProjectPath 并返回 ProjectSnapshot。内部阶段可以拆函数，不能升级成新的公共 Interface 或改变阶段顺序。

`validatePlan()` 是机械检测入口，由 Gateway 的 `validate_project` 工具或其它同进程调用方触发。它必须重新读取磁盘文档并返回 ValidationResult；只有检测通过时才通过 App Bridge 向 UI 发布新的 ProjectSnapshot。

`projectFlow()` 是 App Bridge 的按需流程投影入口，由 `App.In.FlowProjectionRequest` 触发。L2 不依赖 ViewState；L3 只裁剪可见范围，不改变文档定义的调用顺序。服务端生成完整 FlowViewModel 与执行树，前端只消费。
