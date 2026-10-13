# 单次规划迭代

实现 Interface：`Plan() → {{Plan}}`

实现 Skill：`document-first-change`

一次 Plan 调用只完成一次可追踪的规划迭代：Agent 先修改正式文档，再经 MCP 请求 Backend Validate，并把检测结论写进返回的 Plan。

规划的实施单位是一个 Environment/Domain 内部设计单元。Plan 需锚定正式内部设计，并闭合其责任、行为、Type、源码认领、相关测试和跨 Domain Interface；同一设计的文档、实现和测试不得仅因文件数量被人为拆成不同任务。多个独立设计单元须明确依赖顺序。

## 文档修改

Agent 将用户要求归入拥有该事实的 Project、Environment、Domain、Interface、内部设计、Type 或测试文档。文件修改发生在项目目录中；聊天记录或临时记录不能代替正式设计。

每次修改必须完成设计覆盖核对：行为属于哪个 Domain、改变了哪个共同契约或内部机制、是否改变
Type、由哪个可复现场景验收、真实源码由哪份内部设计认领。若无法回答其中任一项，本次 Plan
必须保持 `revise`，不能把未记录决定交给 Build 猜测。

## MCP 检测

修改完成后，Agent 发送 ValidationRequest。Backend 从磁盘重新读取同一项目的 docs，执行 parse、resolve、validatePlanIR 与文档契约检测，再返回 ValidationResult。

## 迭代返回

未通过时返回 `status=revise` 的 Plan，diagnostics 是下一次 `Plan()` 调用的输入；本次 Invocation 到此结束。通过时返回 `status=ready` 的 Plan，Backend 同时把新 ProjectSnapshot 发送给 UI。循环因此由多次独立调用构成，而不是一个无法分辨边界的自循环。

## 伪代码

```pseudo
Plan() → {{Plan}}
  $ 读取用户要求、当前项目文档和上一次 Plan 的 diagnostics : SKILL.md
  $ 修改项目目录中的正式文档文件 : SKILL.md
  Mcp.cross({{ValidationRequest}}).await({{ValidationResult}}) : SKILL.md
  switch ok : SKILL.md
    case 有错误 => Plan : SKILL.md
      $ 生成 status=revise 的 Plan，保留 diagnostics 作为下一次迭代输入 : SKILL.md
      $ return {{Plan}} : SKILL.md
    case 通过 => Build : SKILL.md
      $ 生成 status=ready 的 Plan，固定本轮已通过的文档版本 : SKILL.md
      $ Backend已发布项目刷新通知；当前实现不等待UI重新请求及渲染完成，ready表示文档验证通过 : SKILL.md
      $ return {{Plan}} : SKILL.md
```
