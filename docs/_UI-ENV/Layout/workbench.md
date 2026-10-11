# 工作台组合与分栏

实现文件：`UI ENV/src/Layout/components/FlowWorkbench.tsx`、`UI ENV/src/Layout/workspace/useWorkbenchLayout.ts`、`UI ENV/src/Layout/layoutSettings.ts`、`UI ENV/src/Layout/layout.css`

挂载唯一 Context 控制器，将同一快照与导航端口交给 Documents、Diagram、Review；自身只处理分栏尺寸和宿主组合。不维护 Focus、Stage 目录或项目请求算法，不挂载已弃用 Present。

## 几何与持久化

左侧为文档区域，右侧为项目选择、STAGES、CONTROL。左右两大区域不绘制外边框或内阴影，保留区域背景、内部卡片和可拖动分隔条。mainSplit 默认 0.5，范围 0.28–0.72；stagesSplit 默认 0.22，范围 0.12–0.4；controlSplit 默认 0.48，STAGES 最小 0.18、CONTROL 最小 0.22。当前只保留 STAGES 与 CONTROL 分隔；旧概览比例仅用于保存值的兼容归一化。

layoutSettings 保存 my-ai-workspace:layout，兼容旧 drawers 键；局部更新保留其他字段，防止文档分栏覆盖外层分栏。Documents 的 env/domain/design 比例使用同一 chrome 存储，默认 0.3 / 0.34 / 0.42，范围分别 0.16–0.58 / 0.09–0.62 / 0.22–0.70。首帧默认、挂载恢复、恢复前不回写。

Layout通过Diagram的useDiagramPortOrder取得图间协调结果；端口顺序去重和项目隔离属于Diagram，不在页面组合中实现。

## 右侧布局

项目选择独立放在 STAGES 上方；项目概览迁入 Review 浮动栏。右侧只保留 STAGES 与 CONTROL 的分隔，不再绘制概览区和对应拖条。旧保存比例按剩余图区归一化使用。

Layout 在工作台宿主挂载 Documents 的滚动边缘观察，覆盖文档与浮动汇总正文；算法与样式属于 Documents。
