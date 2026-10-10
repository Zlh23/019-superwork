# 批注集合存取

实现 Interface：`readAnnotations()`、`selectAnnotation()`

实现文件：`Backend ENV/src/AnnotationStore/store.ts`、`Backend ENV/src/AnnotationStore/annotationRoute.ts`、`Backend ENV/src/AnnotationStore/targetValidation.ts`

## 简要描述

按项目保存 Agent 最新提交的完整 AnnotationSet，并向 UI 返回稳定 AnnotationView。Store 只负责事实生命周期和字段规范化；目标是否能在当前页面出现由 UI 判断。

## 生命周期

1. MCP Server 编译目标项目，并用 `targetValidation.ts` 对完整语义链进行校验后调用 replace。
2. Store 为缺省 id、title、severity 与 placement 补入确定值，并保留数组顺序。
3. 整个集合以 project 为键一次替换；校验失败时旧集合保持不变。
4. UI 通过 App Bridge 周期读取当前集合。
5. clear 只删除指定项目集合，不影响其他项目。
6. 当前实现为进程内状态；服务进程重启后集合可以消失。

## 失败边界

project 为空、annotations 为空、同集合 id 重复、message 为空、target 没有任何语义字段，或目标身份无法在 ProjectSnapshot 中闭合时拒绝写入。当前页面是否已经打开该目标仍由 UI 判断；服务端只判断它是否真实存在且可导航。服务端不接受像素坐标来绕过语义定位。

## 当前实现差异

上述目标闭合是设计要求；当前 `flowElementId` 只检查同时指定 Stage，还没有合法元素索引，不能声称全部 Control Flow 目标已经验证存在。UI 消息、switch 与激活身份仍按投影序号生成。文档快照步骤还缺少 `stepId`，导致真实细粒度步骤无法完成当前写入验证。缺口分别登记为 STRUCT-01/02/07，见 `docs/__Problem-Audit.md`；本轮只整理记录，不修改写入行为。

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
