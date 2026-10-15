# 验证文档版本

实现 Skill：`document-first-change`

Plan 与 Build 以协作侧的文档清单和逐文件摘要固定文档版本。该身份用于发现规划、验证和构建之间可观察到的文档变化；不代表 Backend 提供原子快照。

## 版本身份

`DocumentRevision` 使用固定算法标识 `sha256-files-v1`。它由一个有序、无重复的仓库相对文件清单及各文件摘要组成；文件路径和内容摘要按相同下标配对。revision 的相等判定是算法标识、清单长度、每个路径和对应摘要全部相等，不依赖 iterationId、Git HEAD、时间戳或文件 mtime。

每条路径是相对项目仓库根目录的 UTF-8 路径：分隔符统一为 `/`，Unicode 字符先转为 NFC；去掉开头的 `./` 并消解内部 `.`；绝对路径、仍含 `..` 的路径、NUL、反斜杠、规范化后重复的路径和仓库外路径均不能进入 revision。文件访问使用实际枚举到的仓库内路径，revision 保存其规范化形式；若两个实际路径规范化为同一身份则证明不可用。按规范化路径 UTF-8 字节的无符号字典序升序排列。每个文件摘要是读取该实际路径对应普通文件所得原始字节的 SHA-256 小写十六进制值，不对文本做换行、编码或空白转换。路径无法规范化、不能读取、不是普通文件、解析后越出仓库，或清单不能完整确定时，版本证明不可用；不得省略问题文件并继续生成可构建的 revision。

## 清单范围

Plan 先冻结本次单内部设计的正式文档输入范围。清单包含该设计的直接决策输入：Project 与 Architecture 中适用的共同契约、所属 Environment 和 Domain 主文档、该内部设计、所属 Environment/Domain types、该单元直接依赖的公开 Bridge/规则/设计契约，以及该单元的 `_docs/test/` 场景。该版本只覆盖 Validate/Plan/Build 依赖的正式文档与场景契约，不把 Build 将创建或修改的运行时代码/测试代码当作文档输入；因此不得把尚不存在的实现输出路径放进文件摘要清单。若本轮必须新建正式文档，该文档须在 Validate 前由 Plan 创建并纳入完整清单。Skill 根据本次 Plan 的目标和依赖解析完整清单；无法确定必要文件或边界时，Plan 返回 `revise`，不能通过缩小清单来制造 ready。

清单是 Plan 的显式冻结输入。复算时须按同一 Plan 目标和依赖重新解析清单，以检测新增、移除或改变的成员；只对旧 `files` 列表逐个重算摘要不能证明清单未变化。Build 若需要读取或修改不在清单中的正式文件，先返回 `replan`，经新 Plan/Validate 冻结后再继续。

## Plan 验证边界

Plan 在请求 Backend Validate 前，按冻结范围计算 `revisionBefore`；取得 ValidationResult 后，再按相同范围解析清单并计算 `revisionAfter`。只有清单成员完全相同且两份 revision 的算法、路径和摘要逐项相同，才能认定本地前后检查一致。通过条件同时要求 ValidationResult 对应本次 `iterationId` 且 `ok=true`，设计闭合，没有未解决的阻断问题；warning-only 成功可保留 warnings。ready Plan 保存相同的 revision 作为 `documentRevision`，并与该次 ValidationResult 关联。

任一文件新增、移除、路径规范化结果变化或字节摘要变化，或者任一边界无法证明完整清单时，revision 检查失败。无论 Backend 返回 ok 还是 warnings，Plan 都不得返回 ready；应返回 `revise`，给出可定位的 revision/证明诊断，保留已知 Backend diagnostics，并在后续独立 Plan invocation 中重新修改、整理文档并 Validate。ValidationResult 不携带 document revision；本机制不改变 MCP request/response。

## Build 前门禁

Build 只接受 `status=ready` 且包含完整 DocumentRevision、匹配 ValidationResult 的 Plan。在任何文件写入之前，按冻结 Plan 的相同目标和依赖重新解析清单并计算 revision。清单或任一摘要与 Plan 中的 `documentRevision` 不完全相同，或无法完整解析/读取/证明，即立即返回 `BuildResult.status=replan`，记录缺失或失配证据，且本次 Build 不写入任何文件。只有精确匹配后才开始写入；执行所需文件若超出冻结清单，停止并返回 `replan`，不得把新范围并入原 Plan。

该检查是协作侧的前后内容校验，不锁定文件、不创建事务，也不保证 Backend Validate 曾读取某个原子快照。它能依据检查时可见的清单与字节内容判定一致性；不能据此声称 Backend 提供 revision、无法排除检查间发生又恢复的瞬态变化，也不改变现有 MCP 载荷。若业务需要证明服务端实际消费的快照身份，必须另行设计 ProjectDocuments/Workspace/Gateway 的生产和协议契约；本设计不修改 Backend 或 Gateway。

## 与 Plan 和 Build 的分工

[单次规划迭代](plan-iteration.md)负责冻结本轮范围、在 Validate 前后执行同一算法，并仅在 ValidationResult 通过且 revision 一致时产生 ready Plan。[按规划构建](build-from-plan.md)消费该 revision 并在写入前复核；两份调用设计不复制或另定义算法。该文件定义共同版本契约，不新增公开 Interface 或 MCP DTO。

## 迁移与验收状态

当前没有 Agent 运行时 `src/`，行为载体是 `Agent/skills/document-first-change/SKILL.md`。本设计、Skill、类型和 Agent 场景共同定义该协作侧机制；它们不证明已有自动化 runner、Backend 快照能力或真实 Plan/Build 演练。`_docs/test/_Agent-ENV.md` 中的 A-03 场景记录需要的输入和可观察结果；在真实执行并由主 Agent独立复核前保持未验证。
