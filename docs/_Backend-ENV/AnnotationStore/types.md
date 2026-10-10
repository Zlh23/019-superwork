# AnnotationStore · Types

## AnnotationTarget

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `environment` | string? | Environment 名称 |
| `domain` | string? | Domain 名称 |
| `internalFile` | string? | 内部设计文档身份，可带目录、`.md` 或 `__document__:` |
| `interface` | string? | 公开 Interface 名称，可含签名 |
| `stage` | string? | Stage 名称 |
| `elementId` | string? | UI 明确暴露的稳定 annotation element id |
| `flowElementId` | string? | Control Flow 元素身份（消息、分支、激活段等）；稳定性及存在性验证为目标契约，当前差异见下文 |
| `stepId` | string? | 内部设计 Interface 原始步骤的稳定 id；用于定位具体伪代码文字 |

至少一个字段非空。它是语义定位条件而非坐标，不包含 x/y、矩形、DOM selector 或箭头路径。

细粒度 flowElementId 目标必须同时指定 Stage；stepId 必须同时指定 Environment、Domain 与 Interface，且存在于该 Interface 的文档步骤。服务端应拒绝不存在的 Control Flow 元素，但当前仅检查 Stage 与必填条件，真实元素索引验证尚未实现；此缺口保持 OPEN，见 Problem Audit STRUCT-01 / STRUCT-02。

## AgentAnnotation

| 字段 | 类型 | 规则 |
| --- | --- | --- |
| `id` | string | 集合内唯一；缺省时按提交顺序生成 |
| `title` | string | 工具条短标题；缺省时按顺序生成 |
| `message` | string | 必填的完整说明 |
| `kind` | debug \| description | 缺省为 debug。debug 是可供 Human 选择解决方案的调试注释；description 是单纯说明 |
| `solutions` | AnnotationSolution[] | debug 的候选方案；description 必须为空 |
| `target` | AnnotationTarget | 必填语义目标 |
| `severity` | note \| suggestion \| warning | 缺省为 suggestion；不决定 UI 颜色 |
| `placement` | auto \| top \| right \| bottom \| left | 缺省为 auto；只是布局偏好 |

服务端不保存浏览器中的选中、目标可见性、卡片坐标或拖动偏移。

`debug` 与 `description` 是互斥读面：debug 使用红色并允许方案选择；description 使用蓝色，只显示 `message`，不产生“未选”状态，也不能写入 selection。读取旧集合时可把历史 `problem` 归一化为 `debug`，新工具契约不得继续产生 `problem`。

## AnnotationSet

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `id` | string | 本次完整提交的集合身份 |
| `project` | string | 目标项目目录名 |
| `title` | string | 顶部工具条集合标题 |
| `createdAt` | number | 服务端接收时间 |
| `annotations` | AgentAnnotation[] | 保持提交顺序的非空数组 |
| `selections` | Record<annotationId, solutionId> | Human 当前选择；未选项不存在该键 |

AnnotationSet 是一次评审的完整快照。新集合按 project 原子替换旧集合，绝不追加或混合。

## AnnotationView

App Bridge 返回 `{ set: AnnotationSet | null }`。`null` 表示该项目当前没有批注，不表示读取失败。

## AnnotationReceipt

MCP 写入成功返回 `{ ok: true, setId, count }`；失败返回 `{ ok: false, reason }` 并标记工具错误。失败不得覆盖该项目原有集合。

## AnnotationSelectionView

MCP 只读投影：setId、project、集合标题，以及每条批注的 kind、说明、solutions、`selectedSolutionId | null` 和对应方案。description 的 solutions 恒为空且 selectedSolutionId 恒为 null。
