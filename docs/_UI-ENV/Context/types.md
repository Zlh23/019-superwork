# Context · Types

WorkspaceProject 是唯一项目快照；WorkspaceViewState 保存 Stage、事件页签、折叠集合与 WorkspaceFocus。FocusInput 表达导航意图，AnnotationNavigationTarget 允许携带 Stage、元素及步骤身份。Workspace 类型名称保持兼容；源码契约由 project-context.md 唯一认领。

## TestDirectory

字段依据：`UI ENV/src/Context/model.ts`。

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| title | string | 标题 |
| source | string | 文档源文本 |
| focus | FocusInput \| null | 统一阅读焦点 |
| passed | number | 通过测试数 |
| total | number | 测试总数 |
| tests | Array<{title:string;input:string;expected:string;note:string;status:string}> | 测试记录 |
| children | TestDirectory[] | 子节点身份或结构 |
