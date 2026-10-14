# 验证文档版本

作为可选独立协作能力，定义验证文档版本身份、前后变更检测与 Build 前重检。

## 当前实现与迁移来源

`Agent/skills/document-first-change/SKILL.md`、Agent Plan 类型与两个既有设计目前只有对应版本的文字要求。

目标机制尚未完成源码迁移，当前不声明虚构的实现文件或已启用的公开 Interface。迁移来源保持真实认领；实现任务落实后，由主 Agent同步公开声明，由当前内部设计唯一认领本 Domain 的真实文件。

## 目标机制

主 Agent在 [Agent](Agent.md) 明确 Agent 本地 fingerprint 或 Backend snapshot revision 的权威来源、文件集合和比较规则；Cursor 创建正式设计、相关 Plan 类型/Skill 行为与场景证据。[plan-iteration](plan-iteration.md) 负责调用并形成 ready，[build-from-plan](build-from-plan.md) 负责消费门禁，不重复维护版本算法。若纳入两份既有设计更自然，本卡记录不新增及具体承接区段。

## 上下游与职责

Backend revision 若被选中，由主 Agent另外分配 [source-assembly](../../_Backend-ENV/ProjectDocuments/source-assembly.md)/[project-workflows](../../_Backend-ENV/Workspace/project-workflows.md)/[validate-tool](../../_Backend-ENV/Gateway/validate-tool.md) 的生产/协议工作，不能让本 Agent 设计修改 Backend 私有实现；Agent ENV 与 Agent Domain 保留。

## 状态与失败

Plan 的文档版本必须是可核对的内容身份，不能仅用 iterationId、HEAD、时间戳或文件 mtime 代替。构建读取的正式设计、类型、规则及直接依赖必须在同一版本范围内。

在不改变当前 MCP 载荷的过渡方案中，主 Agent记录验证前后同一文件清单的内容摘要；任一文件添加/移除/内容变化使结果无效，ready 不成立。读取应覆盖 Project、Architecture、Environment、Domain、内部设计、types、Bridge/规则及该单元相关测试契约。路径以仓库相对规范路径排序，读取 UTF-8 文件原始字节；摘要使用明确版本化的 SHA-256 算法，文件清单与逐文件摘要一起保存。Build 前重新计算并严格比较；失配返回 replan。

该双重核对是协作侧版本保护，不构成 Backend 已返回原子 snapshot revision 的承诺。若需要证明服务端实际读取快照身份，由主 Agent先设计 ProjectDocuments/Workspace/Gateway 的生产与协议契约，再更换版本来源。

## 交接分工

[单次规划迭代](plan-iteration.md)调用版本记录并决定 ready/revise；[按规划构建](build-from-plan.md)消费版本核对结果。版本比较机制由本设计定义，不在两份调用设计各自维护不同算法。当前 Skill 尚需依本契约落实，不能将文字门禁视为运行证据。

## 交付条件

同版本、验证期间修改、验证后修改、非 ready 与重检失败分别有明确结果；仅加字段不算完成。正式文档、Skill、类型和可演练证据闭合，新建与否独立记录。

Cursor Agent负责该设计的实现闭环，主 Agent负责 Domain 边界和独立复核；测试场景维护在所属 `_docs/test/` 文档，实际结果未产生前保持未验证。
