# Context · Types

WorkspaceProject 是唯一项目快照；WorkspaceViewState 保存 Stage、事件页签、折叠集合与 WorkspaceFocus。FocusInput 表达导航意图；AnnotationNavigationTarget 用源码修订、source file 和 annotationKey 表达批注导航，编译/显示引用仅用于当前快照定位。Workspace 类型名称保持兼容；源码契约由 project-context.md 唯一认领。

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

## FocusInput

导航意图；`envName` 必填。调用 Context 后由唯一 Focus 状态所有者递增 revision 并补齐 `WorkspaceFocus`。

| 字段 | 类型 | 可选 | 含义 |
| --- | --- | --- | --- |
| envName | string | 否 | 目标 Environment 名 |
| domain | string | 是 | Domain；省略表示 Environment 概览 |
| internalFile | string | 是 | 内部设计页签 id，可含 `__document__:` 前缀 |
| interface | string | 是 | 所属内部文档中的 Interface 签名 |
| testId | string | 是 | 测试身份 |

## SourceAnnotationNavigationTarget

可导航的源码批注目标；不继承基于编译节点 ID 的旧 FocusInput target。Context 依据 sourceRevision（来自 AnnotationView，GET /api/annotations）、sourceFile 与 annotationKey 解析完整位置；未解析或不唯一时不产生虚构页面或几何。sourceRevision 属于 AnnotationView，不属于 ProjectSnapshot。这是唯一权威且有效的导航目标类型。

| 字段 | 类型 | 可选 | 含义 |
| --- | --- | --- | --- |
| project | string | 否 | 当前项目目录名；由工作台输入限定 |
| sourceRevision | string | 否 | 生成导航意图时读取的源码修订；不匹配时刷新后重解析 |
| sourceFile | string | 否 | marker 所在的项目源码文件路径 |
| annotationKey | string | 否 | marker 与同文件下方记录的配对键；批注身份 |

## LegacyAnnotationNavigationTarget（已弃用）

仅供未迁移 consumer 编译的类型兼容；运行时直接拒绝，不用于导航。包含旧字段：`envName`/`environment`/`domain`/`internalFile`/`interface`/`stage`/`flowElementId`/`stepId`。
