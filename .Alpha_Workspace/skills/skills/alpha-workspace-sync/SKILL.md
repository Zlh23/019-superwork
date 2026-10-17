---
name: alpha-workspace-sync
description: Keep Alpha Workspace authoritative and synchronized with this repository. Use for every task that reads, creates, changes, or removes project source code, tests, types, fixtures, interfaces, or architecture, and whenever project structure or behavior changes.
---

# Alpha Workspace 同步

对本仓库的任何代码任务都使用本 Skill。Alpha Workspace 是项目结构、能力说明、接口契约和源码归属的唯一项目文档入口；仓库旧代码、历史记录和搜索结果不能覆盖当前 MCP 文档。

## 开始前

1. 先通过已连接的 Alpha Workspace MCP 读取项目状态，以及本次涉及的 Environment、Domain、Aspect、Feature、接口和源码归属。按 MCP 当前提供的工具和参数操作，不猜工具名或数据结构。
2. 从 MCP 文档确定本次代码属于哪个现存概念、负责什么能力、与哪些接口及源码关联，再检查代码消费者和测试。全仓搜索用于查消费者与残留，不替代这一步的概念确认。
3. 若 MCP 结构与用户要求、代码或历史实现冲突，先指出具体冲突并澄清当前应保留的概念；不得从旧实现复活已移除的概念。
4. MCP 不可用、无法读取当前文档或写入失败时，暂停代码修改，只做只读调查并报告阻塞点。不得绕过 MCP 直接改 `.Alpha_Workspace/project.json` 或其他项目 JSON。

## 实施与同步

1. 将每个待改、待新增或待删除的源码路径映射到 Alpha Workspace 的 Aspect。删除前核实消费者，并确认 MCP 中的源码归属也应移除；发现未认领文件时，先依据用户意图补充归属，无法判定则报告用户，不自行删除。
2. 从完整对话中提取用户最终确认的产品行为，包括后续补充、纠正和例外；不能只根据最后一句或代码 diff 整理文档。被用户后续修正的旧要求以最终版本为准。
3. 所有已确认的持久行为都必须归纳到对应 Aspect 的 Feature 中，包括布局、视觉边界、交互方式、最小尺寸、级联规则和错误处理等细节。已有 Feature 时更新其摘要或详细描述，避免为同一能力重复建 Feature；工作记录、阶段过程、计划和历史任务不能写成 Feature。
4. Feature 的摘要用一句话清楚表达能力；详细描述补齐行为边界、例外、方向或选择范围。若用户已确认目标行为但代码尚未完成，仍先把目标行为写入 Feature，并继续实现；不能把未完成误报为已交付。
5. 按一个逻辑实现单元工作。行为或边界确认后，立即通过 MCP 更新对应 Feature、接口说明和源码归属，再进入下一个逻辑单元；不要等到整项任务最后才补文档。
6. 文档只表达当前有效的项目概念与契约。不要仅因旧源码、测试、注释、分支名或历史记录中出现某个词，就把它当成当前概念；例如已移除的 Stage 不得继续作为 Control Flow 的数据或交互模型。
7. 通过 MCP 更新源码归属、结构、Feature 和接口内容。禁止直接编辑 MCP 管理的 JSON 文件，也禁止用代码搜索/替换代替 MCP 文档操作。
8. 每个逻辑单元的 MCP 写入后立即读取相关内容并查询状态，确认内容落库且没有本次改动引入的错误或警告。既有无关问题单独记录，不得声称状态无问题。

## 完成时

报告代码改动与删除、对应的 MCP 文档更新、实际运行的检查及结果、未解决的跨 Aspect 问题。未通过 MCP 验证的同步不得声称完成。用户未授权时不提交、不推送、不截图。
