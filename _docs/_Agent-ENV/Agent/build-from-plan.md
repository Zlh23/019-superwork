# 按规划构建

实现 Interface：`Build() → {{BuildResult}}`

实现 Skill：`document-first-change`

Build 读取已经通过 Validate 的 Plan 与正式文档，并以它们作为系统修改的唯一需求来源。

一次 Build 以一个 Environment/Domain 内部设计单元为工作单位。该单元锚定一份正式内部设计，并将它所需的源码、Type、测试及直接调用点作为同一个实现闭环；文件数量不决定拆分。若 Plan 涉及多个独立设计单元，应写明依赖顺序并逐单元实现和验收。

## 构建边界

只有 `status=ready` 的 Plan 可以进入 Build。若实现时发现文档缺口，不能在代码中临时猜测；应结束本次 Build，并产生需要重新进入 Plan 的证据。

实现中出现文档未声明的新决定时，即使代码可运行也属于文档缺口。Build 必须先返回 Plan 更新
所属 Domain 契约、内部设计、Type 与测试场景，不能把决定只留在代码、注释或测试名称中。

## 完成条件

代码、文档检测、自动测试以及涉及 UI 时的真实页面证据必须一致。每个新增运行时文件必须被内部
设计覆盖，每个新增行为必须有正式契约与验收场景。BuildResult 明确记录成功、失败或需要重新规划，不能用“命令执行完成”代替项目完成。

## 伪代码

```pseudo
Build() → {{BuildResult}}
  $ 读取 status=ready 的 Plan 与对应正式文档 : SKILL.md
  $ 严格按文档修改系统，不从聊天记录补充隐藏需求 : SKILL.md
  $ 执行文档规定的自动检测与真实产品验收 : SKILL.md
  $ return {{BuildResult}} : SKILL.md
```
