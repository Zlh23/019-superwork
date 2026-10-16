# 工作台组合与分栏

实现 Interface：`renderWorkbench()`

实现文件：`UI ENV/src/Layout/components/FlowWorkbench.tsx`、`UI ENV/src/Layout/workspace/useWorkbenchLayout.ts`、`UI ENV/src/Layout/layoutSettings.ts`、`UI ENV/src/Layout/layout.css`

挂载唯一 Context 控制器，并将同一项目快照、Focus 与导航端口交给 Documents、Diagram、Annotations 和 ProjectInspector；自身只处理分栏尺寸和宿主组合。U-19/U-21 的 public render capability 是目标入口。Review 旧实现保留给 U-16/U-17 来源迁移，不再挂载。不维护 Focus、Stage 目录或项目请求算法，不挂载已弃用 Present。

## 几何与持久化

左侧为文档区域，右侧上方为项目选择，下方为 STAGES 与 CONTROL。Domain 区与中间 Aspect 共用一条连续外框，Environment 留在框外。外框沿两区联合轮廓形成带折角的十边形，使用当前 Domain 的强调色；跟随栏宽与 Environment/Domain 高度拖动更新。Aspect 不另加独立外框。保留区域背景、内部卡片和可拖动分隔条。mainSplit 默认 0.5，范围 0.28–0.72；controlSplit 默认 0.48，表示项目选择下方区域中 STAGES 所占比例，范围 0.18–0.78（CONTROL 最小 0.22）。旧概览比例只在读取旧存储时用于一次性归一化；格式 2 不再保存概览比例。

layoutSettings 保存 `my-ai-workspace:layout`，兼容旧 drawers 键及旧 overview/stages 比例；成功读取后写为 {{PersistedLayoutState}}。局部更新保留其他 Domain 字段，防止文档分栏覆盖工作台分栏。Documents 的 env/domain/design 比例使用同一 chrome 存储，默认 0.3 / 0.34 / 0.42，范围分别 0.16–0.58 / 0.09–0.62 / 0.22–0.70。首帧使用默认值，挂载后恢复，恢复前不回写。

两个 separator 的键盘和 ARIA 值须与实际 clamp 同步：主分栏支持左右方向键、Home/End，STAGES/CONTROL 支持上下方向键、Home/End；步长为 0.02。

Layout通过Diagram的useDiagramPortOrder取得图间协调结果；端口顺序去重和项目隔离属于Diagram，不在页面组合中实现。

## 右侧布局

项目选择独立放在 STAGES 上方；项目概览迁入 Review 浮动栏。右侧只保留 STAGES 与 CONTROL 的分隔，不再绘制概览区和对应拖条。旧保存比例按剩余图区归一化使用。

Layout 在工作台宿主挂载 Documents 的滚动边缘观察，覆盖文档与浮动汇总正文；算法与样式属于 Documents。

## 伪代码

```pseudo
renderWorkbench()
  Documents.renderDocs() : FlowWorkbench.tsx
  Diagram.renderStageMap() : FlowWorkbench.tsx
  Diagram.renderSequence() : FlowWorkbench.tsx
  Annotations.renderAnnotations() : FlowWorkbench.tsx
  ProjectInspector.renderProjectInspector(snapshot, focus, navigation) : FlowWorkbench.tsx
```

## 重构目标与实现迁移

该设计承担：组合工作台各 Domain 能力，维护分栏、拖动、比例持久化与框架生命周期，不拥有项目或 Focus。

### 目标契约

将 Layout 行为收窄为 Workbench composition、分栏和生命周期；查清 ratio 的唯一持久化模型与旧键兼容，删除已无消费者算法只能在同单元完成 consumer/测试核查后进行。完善动态 divider 可访问性和保存/恢复状态，不把项目/Focus状态移入 Workbench。

### 审查基线与实现差距

页面组合仍有活动的旧 overview ratio 输入，而设计将其描述为旧字段；拖动算法有测试引用但无组件消费者依据；separator ARIA min/max 与实际比例不同步，持久化恢复时序缺直接测试。

上述为 2026-10-14 本轮正式文档更新前的审查基线。U-02 落实后，overview/stages 拖动算法与测试引用应删除，STAGES/CONTROL 的存储比例与 separator 几何、ARIA 和键盘范围统一；剩余通过独立执行记录，不把文档更新视为真实产品场景验证。

### 依赖与责任

[project-context](../Context/project-context.md) `project-context.md` 持有项目/Focus；本单不实现 Context 状态或重做 UI Domain 拆分。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

组合组件没有业务语义状态；ratio 加载/拖动/保存/恢复及键盘/ARIA 行为有组件级验证；旧算法与旧 source consumer 已核查。运行 Workbench tests、UI typecheck、scoped lint 与 `git diff --check`。真实用户旅程仍由产品验收确认。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
