# Agent · Types

## Plan

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 本次 Plan Invocation 的唯一身份；同值用于该轮 ValidationRequest，并用于匹配 ValidationResult |
| `status` | revise \| ready | revise 表示需再次规划；ready 表示可进入 Build |
| `goal` | string | 从用户要求提炼出的本轮目标 |
| `documentChanges` | string[] | 本轮修改的正式文档及其目的 |
| `documentRevision` | DocumentRevision 或 null | ready 必填；保存 Validate 前后清单与逐文件摘要完全一致的身份，revise 为 null |
| `validationResult` | ValidationResult 或 null | 与本轮 `iterationId` 匹配的 Backend 结果；ready 必填且 `ok=true`；若结果缺失或错配则为 null。匹配结果即使 `ok=false` 或 revision 检查失败也保留 |
| `diagnostics` | string[] | 本轮 Backend diagnostics 与可定位的 Agent 本地 revision/结果协议诊断；ready 可含 Backend warnings，不含未解决的阻断问题 |

## ValidationRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `project` | string | 要从磁盘重新读取的项目目录名 |
| `iterationId` | string | 对应的 Plan Invocation；Plan 发起 Validate 时使用同一值 |

## ValidationResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 对应的 Plan Invocation；Agent 只接受与当前 Plan 相同的值 |
| `ok` | boolean | 文档与 controlled-flow 是否通过机械检测；`ok=false` 是已执行的业务校验结果（MCP `isError=false`），不是 JSON-RPC 协议错误 |
| `diagnostics` | string[] | Backend 返回的 errors 与 warnings；`ok=true` 可包含 warnings |

参数/项目装配/执行异常按 Gateway 契约返回 JSON-RPC error，不构造 ValidationResult。Plan 对该调用返回 `revise`，其 `validationResult` 可为 null，并将可定位的协议失败说明写入 Plan diagnostics。

## BuildResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `status` | complete \| failed \| replan | 构建结论 |
| `evidence` | string[] | 可定位的门禁/失配原因、执行验证及真实产品证据；`status=replan` 时记录被拒绝的 Plan/Revision 条件和本次零写入结果 |

Build 输入门禁要求 Plan 为 `ready`、含完整 `documentRevision`，且 `validationResult` 存在、其 `iterationId` 等于 Plan 的 `iterationId` 并且 `ok=true`。写入前按冻结目标/依赖重新解析完整清单并复算；任何身份差异或证明不可用都返回 `replan` 且不写文件。

## DocumentRevision

协作侧文档版本记录；不是 MCP wire DTO，不意味着 Backend 已返回快照 revision。

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| `algorithm` | string literal `sha256-files-v1` | 必填；该 revision 的路径规范化、排序和内容摘要规则版本 |
| `files` | string[] | 必填；本次单内部设计 Validate/Plan/Build 所依赖的完整正式文档与场景契约清单，不含 Build 的代码输出；按规范化路径 UTF-8 字节升序排列 |
| `digests` | string[] | 必填；与 `files` 等长同序；每项是对应路径文件原始字节的 SHA-256 小写十六进制摘要 |

路径以 `/` 作为分隔符、Unicode 规范化为 NFC，并且不得是绝对路径、包含未消解的 `..`、逃出仓库或规范化后重复；文件访问沿用实际枚举到的仓库路径，revision 保存规范化路径。路径和摘要同下标配对；版本相等要求算法、数组长度、每个路径及对应摘要逐项完全相等。空清单不能形成 ready；清单无法完整确定、任一文件无法读取或证明时没有有效的 DocumentRevision。该对象是可逐项比较的清单与摘要，不另行假设 Backend 生成 revision 或原子快照。
