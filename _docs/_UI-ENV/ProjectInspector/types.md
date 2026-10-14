# ProjectInspector · Types

目标检查面的本地状态；ProjectSnapshot 仍是数据来源，不复制诊断/类型/测试业务模型，不属于 App Bridge wire DTO。

## ProjectInspectorViewState

| 字段 | 类型 | 可选性与含义 |
| --- | --- | --- |
| activeKind | overview / errors / warnings / tests / types | 必填；活动页签枚举 |
| expanded | boolean | 必填；当前正文是否展开 |
| x | number | 必填；本地窗口横向位置 |
| y | number | 必填；本地窗口纵向位置 |
| width | number | 必填；本地展开尺寸宽度 |
| height | number | 必填；本地展开尺寸高度 |
| typeEnvironment | string 或 null | 必填；类型揭示的 Environment 身份，无目标时 null |
| typeName | string 或 null | 必填；对应真实类型名，无目标时 null |

类型目标与当前快照核对后才显示；未定义不猜测，重复名称按引用处 Environment 定位。拖动/resize 会话不跨项目保存为业务事实，Focus 属于 Context。
