# ProjectInspector · Types

这些是 UI 本地展示与组件输入类型，不是 App Bridge wire DTO。项目检查事实始终由 [UI ENV `ProjectSnapshot`](../types.md#projectsnapshot) 提供；导航身份与 Focus 由 Context 所有。

## ProjectInspectorInput

`renderProjectInspector(input)` 的公开输入，由 Layout 从唯一 Context controller 和当前 snapshot 传入。运行时 `InspectionSurfaceProps` 是该公开类型的结构实现。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| project | `WorkspaceProject \| null` | 当前成功快照；null 表示无快照 |
| focus | `WorkspaceFocus \| null` | 当前唯一阅读位置，可缺省 |
| onNavigate | `(target: FocusInput) => void` | 向 Context 提交阅读位置 |
| status? | `"idle" \| "loading" \| "ready" \| "error"` | 可选读取状态；缺省时从 project 推导 ready/idle |
| readError? | `string` | 读取失败文本；仅 `status="error"` 时展示，不混入编译诊断 |

## InspectionTab 与本地窗口状态

活动检查页签：`"overview" \| "error" \| "warn" \| "tests" \| "types"`。本地状态还包括正文展开/收起、浮动位置、窗口尺寸、当前 Environment/类型揭示目标和独立 pointer drag/resize 会话。它们不是 WorkspaceFocus、ProjectSnapshot 或业务状态；不跨项目作为权威事实保存。

## ProjectTypeTarget

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| envName | `string` | 由当前快照解析得到的规范 Environment 名 |
| name | `string` | 由当前快照解析得到的规范 Type 名 |
| revision | `number` | 本次揭示请求的局部序号，使连续相同目标也可再次揭示 |

事件请求只接收可选、未知类型的 `envName` 与 `name`，经 `resolveProjectTypeTarget(project, target)` 后才构造 ProjectTypeTarget。匹配优先精确名称；大小写折叠只有唯一候选时可规范化；指定 Environment 不存在时不全局回退；缺少 Environment 时跨 Environment 必须唯一；重复或歧义目标返回 null。

## 数据来源映射

| 视图 | 唯一事实来源 | 视图行为 |
| --- | --- | --- |
| 概览 | `WorkspaceProject.projectDoc` | `headText || markdown` 交由 Documents 的 OverviewSectionsView 呈现 |
| 错误 | `WorkspaceProject.errors` | 保持数组顺序与原始文本；独立显示数量 |
| 警告 | `WorkspaceProject.warnings` | 保持数组顺序与原始文本；独立显示数量 |
| 测试 | `WorkspaceProject.testTree` | 递归呈现目录通过数、测试记录状态和来源导航 |
| 类型 | `WorkspaceProject.environments[].types` | 按 Environment 展示并提供唯一类型揭示 |

读取状态（idle/loading/error）与成功快照的 errors/warnings 分开。ProjectInspector 不计算诊断等级、不执行测试、不复制类型目录或 Focus。
