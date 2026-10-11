# StageMap 文件设计

实现 Interface：`renderStageMap()`

实现文件：`UI ENV/src/Diagram/panels.css`、`UI ENV/src/Diagram/StageMapPanel.tsx`、`UI ENV/src/Diagram/StageMap.tsx`、`UI ENV/src/Diagram/stageMapModel.ts`

StageMap 把 FlowIR 中的 Stage、入口、出口与转移关系投影成目录图。ELK 只负责几何，不能补写语义；点击结果只更新文档焦点。

## Full Stage 与 Sub Stage

有 stageParents 的项目按父级逐页查看：根页显示无父级的 Stage；父 Stage 卡片带「▸ 子状态数量」入口，打开后只绘制直接子 Stage 的旧式 StageMap。顶栏显示可返回的祖先目录。点击 Stage 仍打开其现有文档与 Control Flow。包含关系不画作转移线；子图不重复父图。旧平面项目保留流程层查看。

## 信息边界

- 当前流程层内：显示 entry 节点（图论起点）、Stage、每个 Stage 唯一的左侧阶段入口、右侧阶段出口和**本层内** Stage 转移边。
- 出口名是目标入口（如 `Build`）；不画 switch case 原因文案。
- Project stage 尾代码只写 `in`；确定性 out 由 Domain Interface 内 `out TargetDomain.TargetInterface()` 推导为无条件边，真实选择才由 `case … => Stage` 推导为带条件边。
- Interface 内部分支、switch 菱形、调用步骤、MCP 工具和时序 Message 不进入 StageMap；它们只进入下方 Control Flow。
- StageMap 不是公开 Interface 目录。一个 Stage 使用了多少 Domain、Interface 或 Event，不改变它只有一个阶段入口这一事实。
- layout pending 时使用无业务含义的中性占位，不能伪造 Stage。
- 父子归属来自编译后的 stageParents（见 [`__Project.md`](../../__Project.md)），不得由 UI 从 Stage 名称猜层级。

## 布局与交互

Stage 和入口出口先形成稳定拓扑，再交给 ELK 计算坐标。ELK 返回结果必须重新绑定原始稳定身份。点击 Stage 选择当前阶段；点击入口或出口定位对应 Domain.Interface 文档，不直接改动 FlowIR。

右键 Stage、入口、出口或转移边时，使用与左键相同的 Stage/tab 语义身份直接揭示其源码文档。右键不保存 SVG 坐标或选择器；若目标是 port/edge，优先打开该事件对应页签，Stage 卡片则打开入口页签。

虚拟图论入口与业务 Stage 必须使用不同身份。虚拟入口在模型中是 `null` source、在 ELK 中使用保留 node id；不得用 `"Start"` 等普通 Stage 名充当哨兵。项目可以合法声明名为 `Start` 的 Stage，其所有出边必须从该 Stage 的右侧 output 发出，绝不能退化为从 entry 圆发出。

旧平面项目的流程层标签写入 ViewState（`activeFlowLayer`）；切换层时若当前 `openStages` 不属于新层，落到该层默认首 Stage。

左右 port 的**上下顺序**由下方 Control 图当前阶段的 Stage IO 栏（上→下）决定；尚无 Control 序时回退为 IR 中的 in/out 序。ELK 使用 `FIXED_ORDER`，不得打乱该序。Control 每次 fit/resize 不得无差别推送新 port 序对象；序未变则 StageMap 不重跑 ELK。

宿主尺寸变化（右卡片分割条、窗口 resize）只 `fitSvgToHost`（ResizeObserver），不清空布局、不闪骨架。仅 Stage 集合或流程层更换时才回中性占位；port 序更新时保留旧图直到新 ELK 就绪。

## 伪代码

```pseudo
renderStageMap()
  $ 从 FlowIR 读取 Stage、in、out 与 tabGroups : stageMapModel.ts
  $ 请求服务端返回 StageMap 逻辑拓扑；UI 使用 ELK 计算浏览器布局 : stageMapModel.ts
  $ layout pending 时显示无语义中性骨架 : StageMap.tsx
  $ 按 activeFlowLayer 过滤本层 Stage 森林；绘制层标签 + Start、Stage、in/out 和层内网边；点击层标签 / Stage 更新 ViewState : StageMap.tsx
```


## scope 根兼容

StageMap 消费编译阶段根；scope 与 in 使用相同几何端口，但 scope 的语义是阶段行为范围，in 是公开能力入口。端口必须保留 kind，不能从名称推断；一个 Stage 只能声明一个根。Update 内部事件不变为额外 Stage 入口。

## 父 Stage 外框与展开动画

打开子图时父 Stage 保留为包住所有直接子 Stage 的外框。外框显示父 Stage 的名字及编译模型中真实的输入／输出；不将父输入擅自接到某个子 Stage，也不把子 Stage 的输出当作父输出。父端口仍按其原 Stage/tab 定位文档与 Control Flow。

点击父卡片的展开入口时，外框从该卡片的屏幕矩形平滑展开至容纳子图的范围，子图随后淡入。动画只改变几何和透明度，不能生成转移或触发业务。减少动画偏好下直接显示最终图。

### 空闲子状态显示

本项目 Update 子图为 Idle、Plan、Build，Idle 是尚待确定进入、退出和转移契约的 Pending 子状态，不能为其补造等待接口或转移。父框内不再绘制额外的虚拟 entry 圆点及其入口引线；根图仍保留虚拟 entry。Idle 的 Pending 卡片使用编译产物，已确定的 Plan / Build 转移保留原值，前端不把 entry 重命名为业务状态。

## 渐进设计 Pending

Pending Stage 卡片使用 SVG 斜线填充，展示 Pending，省略虚构 IO；对应 Control 阅读界面展示说明，不生成执行线。

## 上下文端口

面板只消费 ContextController 的快照、Stage 目录、Focus 与导航回调；图形局部状态仍归 Diagram。Layout 不解释事件或目标路径。

### 服务端页面拓扑

StageMap 页面读取 `IR.stageMapTopologies` 中与当前 Stage 目录对应的逻辑拓扑。入口、出口、包含关系与转移由文档及编译结果确定；旧语法补入口和默认线性关系不在 UI 执行。UI 根据逻辑拓扑计算浏览器端布局并绘制，缺少拓扑时报告明确错误，不回退为浏览器解析。

Control端口顺序仅作为几何排序建议：按已有编译端口重排，未匹配项忽略，未提及的已声明端口保留。不得用顺序建议替换入口/出口集合或重写条件和switchExpression。

端口点击和右键源码揭示从编译navigation读取完整目标，展示标签不参与方法匹配。普通Stage框允许查看其默认文档页；端口不回退到同名或首个接口。

StageMap 拓扑由 Backend 编译；UI 发送项目名与查看路径，禁止上传权威 IR。浏览器根据拓扑计算布局，并显示父 Stage 的输入与输出摘要。
