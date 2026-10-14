# StageMap 空间投影

实现文件：`UI ENV/src/Diagram/geometry/stageMapLayout.ts`

本管线只为状态关系安排位置。状态、合法输入、出口、转移、Entry 与稳定身份来自 Compiler 的 StageMapTopology；不从接口名字反推目标状态。

## 输入与输出

buildStageMapLayout 接收本页 stages、tabGroups、blocks、可选 ControlPortOrder 和 compiled topology。输出 StageMapLayout：尺寸、状态框、端口、出口、转移边、汇入方向标记和文本定位信息。buildStageMapEdges 是从完整布局提取摘要的兼容入口，仍执行布局，不是一份独立拓扑生成器。

## 空间处理步骤

1. buildTopology 将编译拓扑转换成布局使用的 Map，并估计状态框尺寸。身份缺失直接报错。
2. 可选 ControlPortOrder 对本页某状态的合法端口重新排序，保留未匹配端口；据此重新估计该框尺寸。
3. 仅在拓扑含初始进入边时添加虚拟 Entry 节点。它不替代实际业务状态。
4. 构造 ELK 状态节点、输入／输出端口和转移边；提交异步布局。
5. 根据布局结果计算框和端口位置；端口圆点向框内收，转换折线点、标签和输出位置。
6. findMergeArrows 对共享折线汇入关系计算方向标记。这属于已知边的几何识别，不创建新的转移。

## 请求内工作数据

拓扑 Map 保存页面节点、输入、出口及边；ELK 图保存尺寸和连接。所有数据随当前调用结束，不维护状态机激活状态。父子页组合由 projectRequest 负责，本模块只布局指定页面。

## 尺寸与显示规则

状态框最小宽度、标题高度、端口间距、Entry 半径和字符宽度估计在本文件定义。输入输出标签依赖文本长度估计，浏览器字体变化可能影响结果，不能称为精确文字测量。短事件名只影响显示，不改变拓扑身份。

## 验证与限制

应核对多输入、同名不同归属、确定性转移、条件出口、汇入箭头、父子页面及 Control IO 排序。项目已有回归测试覆盖部分这些场景。当前单文件同时包含协议类型、尺寸策略、ELK 装配和几何后处理；是否拆分应依据这些职责，不能用文件拆分代替算法减少。

## 重构目标与实现迁移

该设计承担：布局 StageMap 状态、入口/出口和转移几何，消费明确 topology/端口顺序并保证路径与端点一致。

### 目标契约

端口排序结束后重新路由或重算曲线，使端点与中间路径一致；将 event label canonicalization 移至双方共用的 wire key/提供者契约，避免 UI 自行猜短名；明确跨页边 omit/warning 的产品呈现；保留旧摘要 API 仅限有测试/兼容消费者时。

### 审查基线与实现差距

端口重排后只更新 edge 首尾点，ELK 中间 bendPoints 可能仍以旧位置计算；Backend 与 UI 的 event label 缩写规则不同，可能使 ControlPortOrder 找不到键；兼容 `buildStageMapEdges()` 不接受 ControlPortOrder，跨页边静默跳过。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[flow-projection](../../_Backend-ENV/Compiler/flow-projection.md) topology + [app-bridge](../../_Backend-ENV/Gateway/app-bridge.md) DTO canonical label settled；与 `stage-map.md` 同一业务语义，但本卡只负责 geometry contract。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

改变 ControlPortOrder 的端点、bendPoints 与排序顺序均通过几何测试；限定名/重名事件匹配有 Backend/UI contract fixture；跨页边结果可预期。运行 StageMap geometry tests/typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
