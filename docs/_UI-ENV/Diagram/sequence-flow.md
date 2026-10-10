# 时序 Flow 主流程

实现 Interface：`renderSequence()`、`acceptFlowProjection()`

实现文件：`UI ENV/src/Diagram/FlowDiagram.tsx`、`UI ENV/src/Diagram/scene/index.ts`、`UI ENV/src/Diagram/acceptFlowProjection.ts`

## 简要描述

时序 Flow 以 `sequenceModel` 为唯一语义输入；布局坐标不能反向决定调用、Domain 归属或嵌套。总装流程只协调投影、布局、绘制与交互绑定。

时序图的首要阅读路径是当前 Stage、参与车道、Message 方向和返回值。Environment/Domain 归属、选择组与 await 是结构上下文；重复标签与装饰边框不能抢占主路径。

## 阅读分层

三层图回答三个问题，不能混成一张“什么都画”的图。

1. **StageMap**：下一步去哪个 Stage？只画拓扑与边条件。
2. **控制脊（本图默认）**：当前 Stage 里什么会离开、离开到哪？
   - 入口 → 边界往返 → 离开 `switch` 菱形（短文案）。
   - Domain `switch`：有错误=输出线菱形端（琥珀）；通过=Domain 时间线菱形下端（继续）。
   - 有错误：从菱形立刻连回 Stage out；通过：先续跑后续，再从下方连到 Build out。
3. **Interface 文档对照**：内部步骤与本地分支在左栏怎么做？图上只提供范围与时间锚点，不重排控制脊几何。

## 视觉语义

- 跨 Environment Message、同 Environment Call、await bar 与 lit activation 使用不同视觉语法。
- 调用/回程箭头若紧跟目标 Domain 上的 interface 框：与框同一行，箭头直接指到框边，不先指生命线再另起一行出框。
- 同行 Message 文案（载荷在上、端口在下）必须落在 interface 框外：抬到框顶之上 / 落到框底之下，X 偏向开阔连线段，不得被框挡住。
- 主图不为 stage 标题行留空高（Stage 在 StageMap / IO 栏）；Domain 头到首个 interface 只留短空隙。
- lit / await 激活条是控制脊阅读主路径的一部分，见 [scene-layout.md](./scene-layout.md)。
- Stage IO：**输入与输出同在宿主右侧 overlay**，不随主图 fit 缩放；主图居中。
- Environment 框与成员 Domain 是同一个刚性布局组。
- 带 `=>` 的离开 `switch`：只在 Domain 车道描述；菱形落在 value 生产 Domain；case 贴菱形旁，不写在 Stage IO 曲线上。
- Project stage 尾代码只写 `in`；StageMap out 由 Domain `=> Stage` 推导，不进入本图。不在时序图上画 Stage-out「exit」假注释。
- Interface 展开只增加虚线范围与分组锚点，不重排已有时序元素，也不在图内复制伪代码正文；左栏分组以真实虚线连接对应 expand 锚点。
- 折叠 Environment 时，stub 留在原 Environment 槽位。
- `graph` 与 Mermaid 文本不参与主链。

## 伪代码

```pseudo
renderSequence()
  App.out FlowProjectionRequest : FlowDiagram.tsx
  await FlowProjection : FlowDiagram.tsx
    handle Diagram.App.In.FlowProjection -> acceptFlowProjection() : acceptFlowProjection.ts
  $ layoutSceneFromSequence 生成 FlowScene；布局不得从坐标猜语义 : index.ts
  $ Interface 展开只增加虚线范围与 expand 锚点；左栏伪代码分组虚线指锚点；不画 exit 假注释 : FlowDiagram.tsx
  $ Stage rail：in/out 同在宿主右侧 overlay : FlowDiagram.tsx
  $ renderSceneSvg 分层绘制 Environment、lifeline、message、frame、activation 与 Stage rail : index.ts
  $ morphFlowSvg 用稳定 identity 过渡；完成后恢复滚动并绑定 pathSpark : FlowDiagram.tsx

acceptFlowProjection()
  $ 验证响应成功，且 FlowViewModel 包含 sequenceModel 和 executionTree : acceptFlowProjection.ts
  $ 将服务端模型交给 L4；不得在浏览器调用 project/emit/parse 补齐 : acceptFlowProjection.ts
```

## 执行树透传

renderSceneSvg 将 SceneMeta.executionTree 附在主 SVG 上供动画读取，内容必须等于 Backend 产物。DOM 层仅提供节点 ID 与几何，不成为流程关系来源。





## 阶段作用域读面

StageScope 与一次公开调用的语义分开；Update 的根显示阶段行为，其独立 handler 仍由触发事件选择器阅读。读面与 Interface 展开复用相同锚点技术，但不得据此把 StageBehavior 声明为公开能力。result 保留在原请求续体，不加入独立选择项。
