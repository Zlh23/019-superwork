# 项目编译管线

实现 Interface：`loadProject()`、`projectFlow()`

实现文件：`Backend ENV/src/Compiler/compileProject.ts`、`Backend ENV/src/Compiler/validateWorkspaceDocs.cjs`、`Backend ENV/src/shared/compilationFiles.cjs`、`Backend ENV/src/Compiler/flow/*.ts`、`Backend ENV/src/Compiler/flow/*.cjs`

Compiler 的公开入口协调 Catalog 路径解析、源装配、FlowIR 解析、严格检测和文档投影，并把结果组合成一次性的 ProjectSnapshot。`/api/project` 是这个入口的 HTTP 适配面，不实现 Catalog 的路径规则。

## 管线顺序

1. 接收 Catalog 已确认安全的 ProjectPath。
2. 检查 `_docs/__Project.md`，再装配唯一 controlled-flow source。
3. 解析 source，并展开用于结构检查的 Interface/Event 体副本。
4. WorkspaceDocs 与文档校验消费同一 source、FlowIR 和 CallStructure，不重新装配或解析。文档模型不反向修改 FlowIR。
5. 合并语法、计划、结构与文档 diagnostics。

## 失败语义

路径非法、Project 缺失和文档装配失败分别返回 400、404 或带诊断的失败快照。失败时不伪造成功 IR；能够安全保留的 source 和文档位置仍应返回。

## 伪代码

```pseudo
loadProject()
  Catalog.resolveProject() → {{ProjectPath}} : compileProject.ts
  switch 项目装载前置条件 : compileProject.ts
    case 路径非法 : compileProject.ts
      $ 组装包含路径错误的 ProjectSnapshot 并结束 : compileProject.ts
    case _docs/__Project.md 缺失 : compileProject.ts
      $ 组装 404 ProjectSnapshot 并结束 : compileProject.ts
    case 可以编译 : compileProject.ts
      $ 按 Project 声明读取 Bridge、Environment 和内部设计文档并合并 source : compileProject.ts
      $ parse 声明与 Interface 体；resolve Call、Event 与 Bridge；生成 CallStructure : project.ts
      $ validatePlanIR 拒绝孤立 Interface、错误返回、空分支和歧义调用 : project.ts
      $ loadWorkspaceDocs 生成 Project/Environment/Domain/Type/测试面板 : compileProject.ts
      $ 合并 parse warnings、文档 errors 与结构 judge 结果 : compileProject.ts
      $ 组装 ProjectSnapshot；失败时保留 source 与 diagnostics，不伪造成功 IR : compileProject.ts
  App.out ProjectSnapshot : project.ts

projectFlow()
  $ 按项目名安全读取 docs，复用内部源装配与 L2 编译函数；不接收客户端 IR/source : project.ts
  $ 验证 ViewState 形状；只保留 Stage/Event/折叠选择与 Interface 目标，忽略客户端 steps : project.ts
  $ project 由 CallStructure/sequenceOps 投影 sequenceModel、stayEdges、executionTree 和展开步骤 : project.ts
  App.out FlowProjection : project.ts
```

## Control 事件出口

含 handlerGroups 的 Stage 在 Control 中只展示当前选中事件实际发射的 stage-out。L3 输出 projectedStageOutputs（stage/domain/interface/sourceDomain/sourceEvent）；project 根据此索引过滤本次 Control 的出口。完整 StageMap 仍读取 L2 全部 outputs，不能把 End 出口绑到普通轮询的最后一步。没有运行期阅读分组的既有 Stage 保持原有出口投影。

## 执行树交付

FlowViewModel 必须交付后端生成的 executionTree，与 sequenceModel、stayEdges 和 Interface 展开来自同一编译结果。树穿过 render / SceneMeta 原样交给 UI。Tree 缺失是未提供动画语义，不能让 UI 从画面重建。


## 服务端流程投影

`POST /api/project` 接收 FlowProjectionRequest（项目名、ViewState 的 Stage/Event/折叠选择与 Interface 展开目标）。服务端重新读取该项目 docs，建立 FlowIR，再生成 FlowViewModel 与 executionTree；UI 根据逻辑数据生成 FlowScene；客户端不能上传 IR、source 或展开步骤替换编译事实。请求失败返回显式诊断，不回退到浏览器编译。

## 浏览器边界

浏览器请求和 SVG render 已归 UI Diagram；Compiler 不再导出浏览器 render/present，也不引用 UI 源码或 DOM；场景布局与 SVG 绘制均归 UI Diagram。

## 展开说明的权威输入

projectFlow 从本次编译的 WorkspaceDocs 按 Environment/Domain/Interface 取得完整 steps，作为服务端展开输入；忽略客户端提供的 steps。目标不存在则拒绝，不回退为另一组步骤。CallStructure 的 ops 只用于关联调用实例，不能代替完整文档步骤（包括 mount、状态出口与控制结构）。

Stage输出投影明确交付decisionAnchor（决策id、是否立即离开、分支标签）。只匹配当前Stage内显式target与出口Interface一致、且声明条件一致的唯一分支；有歧义时不提供端点，不按数组顺序兜底。普通终止anchor与决策端点互斥。

Stage输入投影交付唯一interface anchor：候选必须属于当前Stage的进入执行路径，并拥有输入Domain/Interface契约；同名事件处理接口不能代替进入接口。候选不存在或不唯一时保持未连接，不能采用第一个同名元素。

投影响应优先使用 emitted.tabGroups，而不是未折叠的 IR.tabGroups；折叠参与者与页签锚点使用同一份已投影数据，不由 UI 再投影。

## 请求内编译上下文

一次编译的文件读取在请求内按绝对路径复用 UTF-8 内容；作用域结束即释放，不跨请求缓存，不改写 fs。源装配与解析各执行一次，文档投影消费该 IR 的 CallStructure，校验接收已有 workspace/source/ir。独立校验入口自行建立相同作用域。Stage 控制脊检查仍逐 Stage 投影，但直接消费已有 IR，不再逐 Stage parse；覆盖检查也消费该 IR 的投影。HTTP、MCP 入口和诊断规则保持。

HTTP 的 App Bridge 返回与请求形状校验由 Gateway 适配；上述入口伪代码描述组合契约，具体协议实现见 Gateway 内部设计。

## 校验编排

Compiler.validateWorkspaceDocs 统一装配 source/ir/workspace，组合 FileRules.validateDocumentRules 与 Compiler 流程检查。FileRules 不再装配流程、不依赖 Compiler。HTTP/MCP 复用同一完整校验；控制脊与覆盖告警保持。
