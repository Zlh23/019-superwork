# Agent · Types

## Plan

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 本次 Plan Invocation 的稳定身份 |
| `status` | revise \| ready | revise 表示需再次规划；ready 表示可进入 Build |
| `goal` | string | 从用户要求提炼出的本轮目标 |
| `documentChanges` | string[] | 本轮修改的正式文档及其目的 |
| `documentRevision` | DocumentRevision 或 null | revise 可空；ready 必须绑定验证前后核对一致的文档身份 |
| `diagnostics` | string[] | Backend Validate 返回的问题；ready 可含 warnings，不含未解决的阻断问题 |

## ValidationRequest

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `project` | string | 要从磁盘重新读取的项目目录名 |
| `iterationId` | string | 对应的 Plan Invocation |

## ValidationResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 对应的 Plan Invocation |
| `ok` | boolean | 文档与 controlled-flow 是否通过机械检测 |
| `diagnostics` | string[] | errors 与 warnings 的结构化结果 |

## BuildResult

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `status` | complete \| failed \| replan | 构建结论 |
| `evidence` | string[] | 测试、构建与真实产品证据 |

## DocumentRevision

协作侧版本记录；不属于当前 MCP wire DTO，不意味着 Backend 已返回快照 revision。

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| `algorithm` | string | 必填；固定 `sha256-files-v1` |
| `files` | string[] | 必填；参与验证/构建的仓库相对路径清单，规范化并按路径排序 |
| `digests` | string[] | 必填；与 files 同长度同序，每项为该文件原始字节的 SHA-256 十六进制摘要 |

files 不允许重复或逃出项目；两个数组同位置构成路径/内容身份。集合或任何摘要变化均表示失配；字段为空不能形成 ready。
