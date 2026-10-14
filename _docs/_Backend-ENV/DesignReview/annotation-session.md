# 批注集合存取

实现 Interface：`readAnnotations()`、`selectAnnotation()`

实现文件：`Backend ENV/src/DesignReview/store.ts`、`Backend ENV/src/DesignReview/annotationRoute.ts`、`Backend ENV/src/DesignReview/targetValidation.ts`

按项目保存 Agent 最新提交的完整 AnnotationSet，并向 UI 返回稳定 AnnotationView。Store 只负责事实生命周期和字段规范化；目标是否能在当前页面出现由 UI 判断。

## 生命周期

1. MCP Server 编译目标项目，并用 `targetValidation.ts` 对完整语义链进行校验后调用 replace。
2. Store 为缺省 id、title、severity 与 placement 补入确定值，并保留数组顺序。
3. 整个集合以 project 为键一次替换；校验失败时旧集合保持不变。
4. UI 通过 App Bridge 周期读取当前集合。
5. clear 只删除指定项目集合，不影响其他项目。
6. 当前实现为进程内状态；服务进程重启后集合可以消失。

## 失败边界

project 为空、annotations 为空、同集合 id 重复、message 为空、target 没有任何语义字段，或目标身份无法在 ProjectSnapshot 中闭合时拒绝写入。当前页面是否已经打开该目标仍由 UI 判断；服务端负责判断目标是否真实存在且可导航。服务端不接受像素坐标来绕过语义定位。

## 当前实现差异

Backend 在当前项目编译快照中检查 `flowElementId` 是否属于指定 Stage，并检查 `stepId` 是否属于指定 Interface。CallStructure、步骤与序列行使用语义内容身份；相同语义项按同一作用域内的重复序号区分。Overlay 的 activation 障碍仍是一次几何布局中的临时身份，不作为批注目标。

## 伪代码

```pseudo
readAnnotations()
  $ 读取请求项目对应的当前 AnnotationSet；没有时返回空集合 : annotationRoute.ts
  $ 保留批注顺序、目标身份、文案、类型与建议方位 : store.ts
  App.out AnnotationView : annotationRoute.ts

selectAnnotation()
  $ 校验 project、setId、annotationId 和 solutionId；过期集合或非法方案返回错误 : store.ts
  $ 同一方案再次选择则取消；返回更新后的完整集合 : store.ts
  App.out AnnotationView : annotationRoute.ts
```

`replaceAnnotationSet` 与 `clearAnnotationSet` 是 Domain 内部操作，不增加公开 Interface；前者由 `serveAnnotations()` 调用，后者可由 App 清理请求或 MCP `serveClearAnnotations()` 调用。

## 重构目标与实现迁移

该设计承担：规范化并维护项目批注集合、目标合法性、原子替换、读取与选择，明确局部不变量和快照依赖校验。

### 目标契约

明确 DesignReview 的持久/进程内状态、原子替换不变量、校验层级：Store 局部结构不变量由 Domain 拥有，依赖当前 ProjectSnapshot 的目标闭合由明确的 use case/接口拥有。按确认的 CallNode identity 约束目标引用；列齐重复 id、description solutions、空值等失败契约。

### 审查基线与实现差距

Store 在 `sets.set()` 前校验 project、annotation/solution id、description solutions 等并原子替换；设计未完整列出 solution 级失败条件。ProjectSnapshot target 闭合只由 MCP `mcpAnnotationTool.ts:67-80` 编排保证，Store 自身只拒绝无语义字段，不是每个写入入口都保证闭合。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[call-structure](../Compiler/call-structure.md) identity contract 与 Gateway annotation use-case 决策先确认。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

DesignReview 对自身局部不变量的拒绝有直接测试；snapshot-dependent validation 的唯一入口有文档/调用图；批注现有原子替换/选择状态行为保持或按确认迁移。运行 Store/target validation tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
