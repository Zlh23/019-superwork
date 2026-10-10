# Agent ENV

运行时：与用户共同规划和构建项目的 Agent 会话。它通过 `document-first-change` Skill 先修改正式文档，再经 MCP 请求 Backend 检测，并只依据通过检测的文档构建系统。

- 架构基线：Agent 负责需要语义判断的协作；Backend Compiler 负责确定性的格式与闭合检查。
- 关键依赖：项目文档、`document-first-change` Skill、Compiler diagnostics 和测试/浏览器证据。
- 通信边界：Human 提供意图与反馈；Agent 直接修改项目文件，通过 MCP 与 Backend Compiler 交换 ValidationRequest / ValidationResult。其他 MCP 工具不是 Plan Stage 的固定组成。
- 数据生命周期：每次 `Plan()` 只产生一个 Plan；失败 Plan 作为下一次迭代输入，通过 Plan 才能进入 `Build()`。
- 故障边界：无法确定设计归属、文档与实现冲突、验证失败时必须停止交付并继续诊断。
- 所属 Domain：Agent。
- 不负责：解析 controlled-flow、判定路径是否存在、计算 SVG 或替代 Compiler 的机械校验。

类型：[[types.md]]  
实现知识：[[Agent/Agent.md]]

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
