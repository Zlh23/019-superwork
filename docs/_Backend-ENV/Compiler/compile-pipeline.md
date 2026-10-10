# 项目编译管线

实现 Interface：`loadProject()`、`projectFlow()`

实现文件：`Backend ENV/src/Compiler/compileProject.ts`、`Backend ENV/src/Compiler/projectRoute.ts`、`Backend ENV/src/Compiler/flow/*.ts`、`Backend ENV/src/Compiler/flow/*.cjs`

## 简要描述

Compiler 的公开入口协调 Catalog 路径解析、源装配、FlowIR 解析、严格检测和文档投影，并把结果组合成一次性的 ProjectSnapshot。`/api/project` 是这个入口的 HTTP 适配面，不实现 Catalog 的路径规则。

## 管线顺序

1. 接收 Catalog 已确认安全的 ProjectPath。
2. 检查 `docs/__Project.md`，再装配唯一 controlled-flow source。
3. 解析 source，并展开用于结构检查的 Interface/Event 体副本。
4. 独立生成 WorkspaceDocs；文档模型不反向修改 FlowIR。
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
    case docs/__Project.md 缺失 : compileProject.ts
      $ 组装 404 ProjectSnapshot 并结束 : compileProject.ts
    case 可以编译 : compileProject.ts
      $ 按 Project 声明读取 Bridge、Environment 和内部设计文档并合并 source : compileProject.ts
      $ parse 声明与 Interface 体；resolve Call、Event 与 Bridge；生成 CallStructure : project.ts
      $ validatePlanIR 拒绝孤立 Interface、错误返回、空分支和歧义调用 : project.ts
      $ loadWorkspaceDocs 生成 Project/Environment/Domain/Type/测试面板 : compileProject.ts
      $ 合并 parse warnings、文档 errors 与结构 judge 结果 : compileProject.ts
      $ 组装 ProjectSnapshot；失败时保留 source 与 diagnostics，不伪造成功 IR : compileProject.ts
  App.out ProjectSnapshot : projectRoute.ts

projectFlow()
  $ 按项目名安全读取 docs，复用内部源装配与 L2 编译函数；不接收客户端 IR/source : projectRoute.ts
  $ 验证 ViewState 形状；只保留 Stage/Event/折叠选择与 Interface 目标，忽略客户端 steps : projectRoute.ts
  $ project 由 CallStructure/sequenceOps 投影 sequenceModel、stayEdges、executionTree 和展开步骤 : project.ts
  App.out FlowProjection : projectRoute.ts
```

## Control 事件出口

含 handlerGroups 的 Stage 在 Control 中只展示当前选中事件实际发射的 stage-out。L3 输出 projectedStageOutputs（stage/domain/interface/sourceDomain/sourceEvent）；project 根据此索引过滤本次 Control 的出口。完整 StageMap 仍读取 L2 全部 outputs，不能把 End 出口绑到普通轮询的最后一步。没有运行期阅读分组的既有 Stage 保持原有出口投影。

## 执行树交付

FlowViewModel 必须交付后端生成的 executionTree，与 sequenceModel、stayEdges 和 Interface 展开来自同一编译结果。树穿过 render / SceneMeta 原样交给 UI。Tree 缺失是未提供动画语义，不能让 UI 从画面重建。


## 服务端流程投影

`POST /api/project` 接收 FlowProjectionRequest（项目名、ViewState 的 Stage/Event/折叠选择与 Interface 展开目标）。服务端重新读取该项目 docs，建立 FlowIR，再生成 FlowViewModel 与 executionTree；客户端不能上传 IR、source 或展开步骤替换编译事实。请求失败返回显式诊断，不回退到浏览器编译。
