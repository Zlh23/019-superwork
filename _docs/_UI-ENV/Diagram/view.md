# Diagram 设计入口

[绘制与交互](sequence-flow.md)、[动画](flow-animation.md)、[视口与 Overlay](overlay-routing.md) 组成 Control Flow；[StageMap](stage-map.md) 独立。此页仅提供链接，不认领源码。

## 重构目标与实现迁移

该设计承担：维护旧 Diagram 导航页的有效引用与正式索引关系；作为独立文档迁移/退役工作，不认领运行时源码。

### 目标契约

在 `Diagram.md` 作为唯一 Domain 索引的前提下，迁移所有有效链接和文档加载器说明，退役 `view.md`。若 FileRules/外部使用者必须保留路径，则降为短期 redirect-only 页并写明移除条件。

### 审查基线与实现差距

本文件自称 Diagram 设计入口，`Diagram.md` 已有同一份子设计索引；Backend projection 注释称其“权威索引”，另一设计称历史页；无实现认领。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

本卡可删除导航文档但不可删除 `stage-map.md`、Control Flow 或其实现。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

全仓、文档 validator 和 Loader 无死链接；没有第二个自称权威的 Diagram index；删除/保留结论与 source projection 规则一致。运行文档验证测试。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
