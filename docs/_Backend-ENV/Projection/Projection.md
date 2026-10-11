# Domain Projection

## 简介

Projection 校验查看选择并生成逻辑视图。后端交付状态拓扑、参与者、调用实例、执行序列、分支、等待、步骤归属和稳定身份；不交付像素坐标、宽高、颜色、文字位置或障碍矩形。UI 根据这些数据布局与绘制，不重新解释调用次序。

## 维护状态

1. 不维护跨请求状态。项目快照、阅读选择和执行视图都是请求内临时数据，不表示实际运行状态。

## 边界与通信

Gateway 解码请求，Projection 验证项目及目标，委托 Compiler 生成逻辑投影。Control 响应为 modelVersion 4 的 viewModel，不含 scene；StageMap 响应含合法 topology、parentTopology、tabGroups 和页面成员。前端计算布局；executionTree 和语义身份不能由布局修改。

## 内部设计

[查看请求与结果组合](projection-request.md)。几何算法归 UI Diagram，源码认领与详细布局设计同时迁移。
