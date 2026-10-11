# 查看请求与结果组合

实现文件：`Backend ENV/src/Projection/projectRequest.ts`

本入口是协议无关的异步函数，接受未可信的请求对象，返回 body/status；不接收 NextRequest，也不创建 NextResponse。Gateway 负责调用它。

## 请求分类与验证

StageMap 请求携带 viewKind、项目名、stages、parentStage 和可选 controlPortOrder；stages 必须匹配编译后的合法页面键，父状态必须与页面成员归属一致。端口阅读顺序只排序已声明端口，不增加端口或转移。

Control 请求携带 viewState；openStages、collapsedEnvs 及可选 activeTabs 必须是字符串数组。展开目标必须有 envName/domain/interface。只复制目标字段，客户端提供的 steps 不生效。

## 数据取得与执行链

1. compileProject 安全读取并编译当前项目。失败或含错误时拒绝投影，不绕过校验。
2. StageMap 从 ir.stageMapTopologies 选择完整页拓扑，返回合法 topology；指定父状态时同时返回 parentTopology，布局由 UI 计算。
3. Control 展开目标从快照的 Environment/Domain/Interface 目录查找；使用文档中的步骤。当前 Interface 匹配去掉参数部分，此规则不是新的稳定身份保证。
4. Compiler.project 根据阅读选择生成执行视图；返回 modelVersion 4 的逻辑视图，不包含 scene。响应保留 viewModel，不让客户端反向提交语义。

## 错误与临时数据

400 表示输入形状问题；422 表示编译、页面、目标或投影不成立。响应错误保留具体原因。compiled、expandedInterface、viewModel 均是单请求临时数据；入口没有缓存，也不发更新通知。

## 检查场景

无效 JSON 由 Gateway 拒绝；空请求由本入口拒绝。合法 StageMap 页、错误父页、不存在接口、客户端伪造 steps、编译失败，以及有效 Control 展开应分别复查。生产接口仅返回成功不证明场景内容正确。
