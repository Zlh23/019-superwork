# Agent · Types

## Plan

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `iterationId` | string | 本次 Plan Invocation 的稳定身份 |
| `status` | revise \| ready | revise 表示需再次规划；ready 表示可进入 Build |
| `goal` | string | 从用户要求提炼出的本轮目标 |
| `documentChanges` | string[] | 本轮修改的正式文档及其目的 |
| `diagnostics` | string[] | Backend Validate 返回的问题；通过时为空 |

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
