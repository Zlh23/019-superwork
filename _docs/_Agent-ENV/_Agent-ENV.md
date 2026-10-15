# Agent ENV

### 基础与依赖

1. **Agent 会话环境**

   与用户协作，不是浏览器或 Backend 内的运行代码。

2. **正式文档与 Skill**

   依据正式文档，使用 document-first-change Skill 先更新设计再构建。

3. **验证依据**

   使用 Compiler diagnostics、测试和浏览器证据；Agent 处理设计判断，Backend 执行机械检查。

### 外部沟通

1. **与人类沟通**

   通过会话接收意图、确认与反馈。

2. **与项目文件沟通**

   直接修改正式文档和源码，不用聊天记录代替设计。

3. **与 Backend 沟通**

   通过 MCP Bridge 发送 ValidationRequest、接收 ValidationResult；其他工具按任务需要使用。

4. **迭代与交付边界**

   Plan 未通过时以新迭代继续规划，通过的 Plan 才是 Build 依据；设计无法确认或验证失败时不标记交付完成。

### Domain 职责

| Domain | 负责什么 |
| --- | --- |
| Agent | [规划、构建与交付](./Agent/Agent.md) |

```controlled-flow
declare environment Agent ENV

  import bridge Mcp [[../bridge/_Mcp-Bridge.md]]

  domain Agent
    Plan() → {{Plan}} [Mcp.out ValidationRequest, Mcp.in ValidationResult]
    Build() → {{BuildResult}}
```

### 文档执行责任

Environment 结构保持；主 Agent依据各 Domain 主文档维护职责、公开声明、依赖和执行范围；经用户授权的 Codex subagent 依据一份完整内部设计完成闭环。依赖满足且认领路径不重叠时可并行，共享 Environment/Architecture/进度/台账/公共入口由主 Agent统一编辑。正式执行关系见 [正式文档执行编排](../_Agent-ENV/Agent/refactoring-execution.md)。Environment 级验证包括该环境独立运行/协作条件、每个 Domain 的代表性场景与跨环境通信；当前文档更新不代表这些验证已完成。Agent ENV 目前没有 Plan/Build runtime runner；协作规则和静态文档核对不能当作 Plan/Build 产品运行证据。
