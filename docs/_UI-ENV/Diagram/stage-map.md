# StageMap 文件设计

实现 Interface：`renderStageMap()`

实现文件：`UI ENV/src/Diagram/StageMap.tsx`、`UI ENV/src/Diagram/stageMapModel.ts`

## 简要描述

StageMap 把 FlowIR 中的 Stage、入口、出口与转移关系投影成目录图。ELK 只负责几何，不能补写语义；点击结果只更新文档焦点。

**顶层流程层标签**：StageMap 上方（或图内）提供可切换标签，每个标签对应一片**独立 Stage 森林**（如「协作」= Plan/Build，「生命」= Start/Update/End）。切标签只切换当前可见森林与 Control 投影的 Stage 集合；不跨层画边。层内仍可有 per-Stage 的入口 tab（既有 `tabGroups`）。

## 信息边界

- 当前流程层内：显示 entry 节点（图论起点）、Stage、每个 Stage 唯一的左侧阶段入口、右侧阶段出口和**本层内** Stage 转移边。
- 出口名是目标入口（如 `Build`）；不画 switch case 原因文案。
- Project stage 尾代码只写 `in`；确定性 out 由 Domain Interface 内 `out TargetDomain.TargetInterface()` 推导为无条件边，真实选择才由 `case … => Stage` 推导为带条件边。
- Interface 内部分支、switch 菱形、调用步骤、MCP 工具和时序 Message 不进入 StageMap；它们只进入下方 Control Flow。
- StageMap 不是公开 Interface 目录。一个 Stage 使用了多少 Domain、Interface 或 Event，不改变它只有一个阶段入口这一事实。
- layout pending 时使用无业务含义的中性占位，不能伪造 Stage。
- 流程层列表与 Stage→层 归属是产品契约（见 [`__Project.md`](../../__Project.md)），不得由 UI 臆造层。

## 布局与交互

Stage 和入口出口先形成稳定拓扑，再交给 ELK 计算坐标。ELK 返回结果必须重新绑定原始稳定身份。点击 Stage 选择当前阶段；点击入口或出口定位对应 Domain.Interface 文档，不直接改动 FlowIR。

右键 Stage、入口、出口或转移边时，使用与左键相同的 Stage/tab 语义身份直接揭示其源码文档。右键不保存 SVG 坐标或选择器；若目标是 port/edge，优先打开该事件对应页签，Stage 卡片则打开入口页签。

虚拟图论入口与业务 Stage 必须使用不同身份。虚拟入口在模型中是 `null` source、在 ELK 中使用保留 node id；不得用 `"Start"` 等普通 Stage 名充当哨兵。项目可以合法声明名为 `Start` 的 Stage，其所有出边必须从该 Stage 的右侧 output 发出，绝不能退化为从 entry 圆发出。

流程层标签写入 ViewState（`activeFlowLayer`）；切换层时若当前 `openStages` 不属于新层，落到该层默认首 Stage。

左右 port 的**上下顺序**由下方 Control 图当前阶段的 Stage IO 栏（上→下）决定；尚无 Control 序时回退为 IR 中的 in/out 序。ELK 使用 `FIXED_ORDER`，不得打乱该序。Control 每次 fit/resize 不得无差别推送新 port 序对象；序未变则 StageMap 不重跑 ELK。

宿主尺寸变化（右卡片分割条、窗口 resize）只 `fitSvgToHost`（ResizeObserver），不清空布局、不闪骨架。仅 Stage 集合或流程层更换时才回中性占位；port 序更新时保留旧图直到新 ELK 就绪。

## 伪代码

```pseudo
renderStageMap()
  $ 从 FlowIR 读取 Stage、in、out 与 tabGroups : stageMapModel.ts
  $ 生成拓扑；ELK 只计算卡片与边的几何 : stageMapModel.ts
  $ layout pending 时显示无语义中性骨架 : StageMap.tsx
  $ 按 activeFlowLayer 过滤本层 Stage 森林；绘制层标签 + Start、Stage、in/out 和层内网边；点击层标签 / Stage 更新 ViewState : StageMap.tsx
```


## scope 根兼容

StageMap 消费编译阶段根；scope 与 in 使用相同几何端口，但 scope 的语义是阶段行为范围，in 是公开能力入口。端口必须保留 kind，不能从名称推断；一个 Stage 只能声明一个根。Update 内部事件不变为额外 Stage 入口。
