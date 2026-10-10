# Domain Layout

实现文件：`UI ENV/src/app/**`

## 简介

Layout 管**整个工作台怎么摆**：左右卡片、右三层（项目概览 / STAGES / CONTROL）、分栏比例、
左栏文档读面、项目加载与唯一 ViewState。它不回答「图上一条线怎么画」——那是 Diagram；
也不回答「问答浮层怎么出现」——那是 Floating。

## to do

持有 selected/loading/project 与 WorkspaceViewState；分栏 chrome 写入 `localStorage`。
同项目重载恢复视图；换项目清内存后恢复目标项目视图。

## 历史

（暂无）

## 边界

负责工作台几何组合、项目请求/接纳、文档导航与左栏读面；不计算流程图 SVG 几何，不轮询 Present。

## 源码归属

公共 Next 薄入口由本主文件唯一认领；Layout 私有源码由本 Domain 的内部设计文件分别认领，不重复认领。
- 类型：[types.md](./types.md)

## 实现契约

### 公开边界

只由本 Domain 自己使用的功能归为内部步骤或私有方法；异步回调、消息接收和功能需求本身都不构成公开 Interface 的理由。项目请求与快照接纳归入私有 StageBehavior `updateWorkspace()`，不独立公开。公开 Interface 须有实际跨 Domain 调用或真实 Stage 契约；运行期回调可在所属 Interface 内内联 `handle`。

### 目标与不变量

- 一份 `WorkspaceProject` + 一份 ViewState；左文档 / 右概览与图 / 浮层入口都读同一快照。
- 左右卡片 + 右三层是唯一布局；禁止上下覆盖抽屉回潮。
- Start 只建立实例与持续控制器。Update 通过独立 handle 表达项目请求、接纳、宿主投影、问答和批注；回调并非顺序命令链，Present/Annotation 更新不重画全部项目图。End 由卸载触发，释放浏览器资源并撤销迟到结果提交权。

### 关注点

| 关心 | 不关心 |
| --- | --- |
| 整页如何分栏、焦点、项目切换 | StageMap/时序的 L3→L4 投影与 overlay 曲线 |
| 左栏 ENV/Domain/伪代码读面结构 | Present 轮询退避与浮层交互细节 |

### Interface 落地
