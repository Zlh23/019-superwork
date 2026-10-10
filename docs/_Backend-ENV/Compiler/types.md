# Compiler · Types

Compiler 使用 Environment 的 `ProjectRequest`、`ProjectPath`、`FlowIR` 与 `ProjectSnapshot`。
内部 AST、CallStructure 和文档片段结构以 [`../../__Architecture.md`](../../__Architecture.md) 的源码映射为准。

## 运行期事件阅读索引

FlowIR.handlerGroups 为可选 FlowTabGroup[]，从入口体直接 handle 编译。每个 tab 包含稳定 id、Domain.Event label 与 anchorDomain；它不是额外 Stage 入口，不参与 StageMap 端口生成。WorkspaceViewState.activeTabs 同时保存入口选择和运行期事件选择；恢复时按两种索引消毒。


## StageScope 类型补充

StageScope 包含 stage、rootKind（scope / in）、owner、behavior、handlers。handler 包含 domain / event / kind，以及 continuations；请求续体包含 bridge、requestType、replyType、receiver domain / event 和 correlation=invocation。它描述静态请求归属，不是实际请求 ID 或运行记录。

StageBehavior 读面保留 declarationKind=stage-behavior；StageMap 输入端口保留 rootKind=scope，执行树中对应 sequence 保留 stageScope=true。公开能力继续使用 Interface 声明，私有阶段行为不加入 declaredInterfaces。

DataFlow 节点携带 domain/interface（有实际调用归属时），支持 UI 显示该调用位置的具名参数来源。结构字段与数据关系各有可批注的稳定身份；字段提取不是新公开接口。
