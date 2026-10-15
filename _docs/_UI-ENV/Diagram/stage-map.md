# StageMap 文件设计

实现 Interface：`renderStageMap()`

实现文件：`UI ENV/src/Diagram/panels.css`、`UI ENV/src/Diagram/StageMapPanel.tsx`、`UI ENV/src/Diagram/StageMap.tsx`、`UI ENV/src/Diagram/stageMapModel.ts`

StageMap 把 FlowIR 中的 Stage、入口、出口与转移关系投影成目录图。ELK 只负责几何，不能补写语义；点击结果只更新文档焦点。

## Full Stage 与 Sub Stage

StageMap 按父级逐页查看：根页显示无父级的 Stage；父 Stage 卡片带「▸ 子状态数量」入口，打开后只绘制直接子 Stage。顶栏显示可返回的祖先目录。点击 Stage 仍打开其现有文档与 Control Flow。包含关系不画作转移线；子图不重复父图。Stage 标签不形成额外的产品分层。

## 信息边界

- 当前目录内：显示 entry 节点（图论起点）、Stage、显式声明的左侧阶段入口、右侧阶段出口和可解析的 Stage 转移边。
- 出口名是目标入口（如 `Build`）；不画 switch case 原因文案。
- Project stage 尾代码只写 `in`；确定性 out 由 Domain Interface 内 `out TargetDomain.TargetInterface()` 推导为无条件边，真实选择才由 `case … => Stage` 推导为带条件边。
- Interface 内部分支、switch 菱形、调用步骤、MCP 工具和时序 Message 不进入 StageMap；它们只进入下方 Control Flow。
- StageMap 不是公开 Interface 目录。一个 Stage 使用了多少 Domain、Interface 或 Event，不改变它只有一个阶段入口这一事实。
- 布局结果尚未就绪时使用无业务含义的中性占位，不能伪造 Stage。
- 父子归属来自编译后的 stageParents（见 [`__Project.md`](../../__Project.md)），不得由 UI 从 Stage 名称猜层级。

## 布局与交互

Stage 和入口出口先形成稳定拓扑，再交给 ELK 计算坐标。ELK 返回结果必须重新绑定原始稳定身份。点击 Stage 选择当前阶段；点击入口或出口定位对应 Domain.Interface 文档，不直接改动 FlowIR。

右键 Stage、入口、出口或转移边时，使用与左键相同的 Stage/tab 语义身份直接揭示其源码文档。右键不保存 SVG 坐标或选择器；若目标是 port/edge，优先打开该事件对应页签，Stage 卡片则打开入口页签。

虚拟图论入口与业务 Stage 必须使用不同身份。虚拟入口在模型中是 `null` source、在 ELK 中使用保留 node id；不得用 `"Start"` 等普通 Stage 名充当哨兵。项目可以合法声明名为 `Start` 的 Stage，其所有出边必须从该 Stage 的右侧 output 发出，绝不能退化为从 entry 圆发出。

StageMap 按 Project 声明的 Stage 及其包含关系展示；不按产品 Stage 名称分层或补造层间入口。

左右 port 的**上下顺序**由下方 Control 图当前阶段的 Stage IO 栏（上→下）决定；尚无 Control 序时回退为 IR 中的 in/out 序。ELK 使用 `FIXED_ORDER`，不得打乱该序。Control 每次 fit/resize 不得无差别推送新 port 序对象；序未变则 StageMap 不重跑 ELK。

宿主尺寸变化（右卡片分割条、窗口 resize）只 `fitSvgToHost`（ResizeObserver），不清空布局、不闪骨架。仅 Stage 集合或目录更换时才回中性占位；port 序更新时保留旧图直到新 ELK 就绪。

## 伪代码

```pseudo
renderStageMap()
  $ 从 FlowIR 读取 Stage、in、out 与 tabGroups : stageMapModel.ts
  $ 请求服务端返回 StageMap 逻辑拓扑；UI 使用 ELK 计算浏览器布局 : stageMapModel.ts
  $ 布局结果尚未就绪时显示无语义中性骨架 : StageMap.tsx
  $ 按文档声明的 Stage 包含关系选择当前目录；绘制 Stage、in/out 与已声明转移；Stage 点击进入文档 : StageMap.tsx
```


## scope 根兼容

StageMap 消费编译阶段根；scope 与 in 使用相同几何端口，但 scope 的语义是阶段行为范围，in 是公开能力入口。端口必须保留 kind，不能从名称推断；一个 Stage 只能声明一个根。Update 内部事件不变为额外 Stage 入口。

## 父 Stage 外框与展开动画

打开子图时父 Stage 保留为包住所有直接子 Stage 的外框。外框显示父 Stage 的名字及编译模型中真实的输入／输出；不将父输入擅自接到某个子 Stage，也不把子 Stage 的输出当作父输出。父端口仍按其原 Stage/tab 定位文档与 Control Flow。

点击父卡片的展开入口时，外框从该卡片的屏幕矩形平滑展开至容纳子图的范围，子图随后淡入。动画只改变几何和透明度，不能生成转移或触发业务。减少动画偏好下直接显示最终图。

## 上下文端口

面板只消费 ContextController 的快照、Stage 目录、Focus 与导航回调；图形局部状态仍归 Diagram。Layout 不解释事件或目标路径。

### 服务端页面拓扑

StageMap 页面读取 `IR.stageMapTopologies` 中与当前 Stage 目录对应的逻辑拓扑。入口、出口、包含关系与转移由文档及编译结果确定；不按 Stage 标签或排列顺序补造入口和线性关系。UI 根据逻辑拓扑计算浏览器端布局并绘制，缺少拓扑时报告明确错误，不回退为浏览器解析。

Control端口顺序仅作为几何排序建议：按已有编译端口重排，未匹配项忽略，未提及的已声明端口保留。不得用顺序建议替换入口/出口集合或重写条件和switchExpression。

端口点击和右键源码揭示从编译navigation读取完整目标，展示标签不参与方法匹配。普通Stage框允许查看其默认文档页；端口不回退到同名或首个接口。

StageMap 拓扑由 Backend 编译；UI 发送项目名与查看路径，禁止上传权威 IR。浏览器根据拓扑计算布局，并显示父 Stage 的输入与输出摘要。

## 重构目标与实现迁移

该设计承担：呈现 StageMap 页面/父子目录与状态交互，消费生产 topology 和布局，不从 IR/文字补造语义。U-14 实现完成：语义身份端口排序通过 `stageRailPortOrderByIdentity` 从 StageRail sockets 的精确 domain/interface 派生，优先于 legacy label-only 排序；`requestStageMap` 根据身份排序是否存在发送 `controlPortOrderByIdentity` 或 `controlPortOrder`；消费后端 `controlPortOrderByIdentity` 响应通过 U-11 `buildStageMapLayout` 的可选第六参数；U-14 拥有独立测试文件 `test/lib/diagram/stageMap.test.mjs`（16 项直接测试）；StageMap 渲染、交互、父级外框/展开动画、上下文端口、导航/源码揭示均已在 StageMap.tsx 实现。

### 目标契约

消费 [flow-projection](../../_Backend-ENV/Compiler/flow-projection.md)/[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) 真实生产 root kind 并删除 wrapper 专属伪输入；依据 主 Agent 的 Domain 设计 已确认的父卡片/展开按钮/出口 click 与 context-menu 行为更新 UI 和正式文档；对嵌套目录只布局可见 topology；使用 [geometry-stage-map](geometry-stage-map.md) 已交付的排序/路由结果，不重复修改其布局算法；把布局失效条件从任意 IR identity 收敛到实际 stages/order/parent inputs。

### 审查基线与实现差距

生产 `stageMapModel.ts` 向布局传空 blocks；Backend topology、App Bridge DTO 都缺 scope/in root kind，因此生产 Update scope 被推成 in。测试 wrapper 注入了生产 payload 没有的 `ir.blocks`。父 Stage 主体点击展开与文档所说点击打开内容矛盾；出口 navigation 未传；嵌套页面隐藏虚拟 entry 但 ELK 仍布局；IR 新引用会触发重复 request/layout。

U-14 已解决：语义身份端口排序从 StageRail sockets 派生，identity order 优先于 legacy order；requestStageMap 根据身份是否存在发送相应字段；U-14 独立测试文件 `test/lib/diagram/stageMap.test.mjs`（16 项）覆盖生产请求与消费行为、项目切换状态、精确导航及父级 SVG 身份。以下“审查基线”段落仅记录实现前的差距，不表示当前代码仍处于该状态。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

必须等待用户/主 Agent确认父卡片、出口导航及 root kind 是否保留；依赖 [flow-projection](../../_Backend-ENV/Compiler/flow-projection.md)→[app-bridge](../../_Backend-ENV/Gateway/app-bridge.md)→[stage-map](stage-map.md) 顺序。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

U-14 直接测试 `test/lib/diagram/stageMap.test.mjs` 16 项：身份派生、空 rail、跨 Domain 同短名区分、condition 精确保留、identity/legacy request 发送优先级、消费身份顺序、按 port ID 应用 inputKinds、唯一/歧义 exit 导航、项目级顺序 reducer 的互斥/清空/过期动作与项目切换、edge 精确 `toPortId` 导航、父级 port 导航、exit 导航和 framed parent SVG 编译 ID/生产 resolver。U-11 几何测试 25 项保持独立。主 Agent 独立验收：U-14 16/16、U-11 25/25、UI typecheck 与 `git diff --check` 通过。未运行 UI 全量测试、build、文档 validator 或浏览器验收；对应场景仍未验证。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
