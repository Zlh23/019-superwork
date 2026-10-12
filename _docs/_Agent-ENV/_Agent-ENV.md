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

## Environment Verification

| Test | Action | Expected evidence | Result |
| --- | --- | --- | --- |
| AG-PRE-01 | 给出会改变项目的用户意图 | `Plan()` 先修改正式文档并发出 ValidationRequest | - [ ] |
| AG-PRE-02 | 文档存在机械错误 | Compiler diagnostics 阻止进入交付 | - [x] |
| AG-POST-01 | Validate 失败 | 返回 revise Plan；下一次调用形成新的 iterationId | - [ ] |
| AG-POST-02 | Validate 通过 | 返回 ready Plan，UI 收到新的 ProjectSnapshot | - [ ] |
| AG-POST-03 | 执行 Build | BuildResult 可追溯到 ready Plan、正式文档与验证证据 | - [ ] |
