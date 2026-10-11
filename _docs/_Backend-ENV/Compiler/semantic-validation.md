# 语义与文档校验

实现 Interface：`validatePlan() → {{ValidationResult}}`

实现文件：`Backend ENV/src/Compiler/flow/internal/validatePlan.cjs`、`Backend ENV/src/Compiler/flow/internal/judge.cjs`、`Backend ENV/src/Compiler/flow/internal/validateControlSpine.cjs`

编译完成前必须通过硬性语义检查。检测器只报告文档事实之间的矛盾，不在 renderer 或 layout 中替文档补救。

## 检查层次

分文档规则与投影规则都必须过；只保证“文件写得合法”不够，还要保证交给 UI 的 Stage 数据仍是连续控制脊。

1. **controlled-flow 文档规则**：调用、Event、返回值、分支、变量时间轴和孤立 Interface。
2. **Type 规则**：每个引用必须在所属 Environment 的 `types.md` 中闭合。
3. **Domain / 内部设计规则**：字段类型、Interface↔实现设计一一对应、源码/Skill 载体存在。
4. **源码覆盖检查**：依据 [FileRules 源码规则](../FileRules/source-layout.md)核对 owner 索引；UI 组件可达性检查从 `UI ENV/app` 起始。
5. **控制脊投影规则（交给 UI 前）**：对每个 Stage 实际 `compileFlow`，核对投影是否忠实于已声明结构（例如文档写了 `Gateway` 调 `validatePlan`，图上就不能丢掉该调用）。
   **是否需要调用回程由 Domain 设计决定**（`Call() → ResultType` 才投影回程）；Compiler 不得用包装逻辑强行补箭头。设计规矩见 Skill `document-first-change`。

## 诊断原则

结构歧义是 error；表达方式可改善但不改变语义时才是 warning。UI 必须展示 diagnostics，不能把失败快照包装成成功项目。控制脊断裂与文档错误同级，不得只靠人工看图发现。

## 检测通过后的 UI 更新

`validatePlan()` 与 `/api/project` 共用 `compileProject`。errors 为空才发布 project-update；浏览器通过 SSE 收到当前项目名后重新装载 ProjectSnapshot。失败结果只返回调用方，不触发 UI 使用无效文档。MCP 工具参数与传输面见 `Gateway/json-rpc-surface.md`。

## 伪代码

```pseudo
validatePlan() → {{ValidationResult}}
  $ 从 {{ValidationRequest}} 取得项目名与 iterationId : validatePlan.cjs
  $ 重新读取磁盘中的 docs，不复用旧 ProjectSnapshot : validatePlan.cjs
  $ 执行与 loadProject 相同的 parse、resolve、validatePlanIR 和文档契约检测 : validatePlan.cjs
  switch errors.length : validatePlan.cjs
    case 大于 0 · 文档有错误 : validatePlan.cjs
      $ 组装 ok=false 的 {{ValidationResult}} 与 diagnostics : validatePlan.cjs
      $ return {{ValidationResult}} : validatePlan.cjs
    case 等于 0 · 文档通过 : validatePlan.cjs
      $ 组装 ok=true 的 {{ValidationResult}} 与 diagnostics；项目快照保留在编译结果中，不在此直接发布 : validatePlan.cjs
      $ return {{ValidationResult}} : validatePlan.cjs
```

## 已编译输入复用

控制脊校验优先使用 projectIr 对已有 IR 逐 Stage 投影，旧 compileFlow 回调仅保留调用兼容。检查内容和失败诊断不变；覆盖检查直接投影同一 IR，不重新解析 source。
