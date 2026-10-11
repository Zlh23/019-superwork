environment Backend ENV
  pretest Node 服务监听 9664
  pretest projects 根目录可读
  pretest 非法项目名被 safeProjectDir 拒绝

  domain Catalog
    listProjects()
      [x] 只列有效项目
        in: projects root
        out: sorted ProjectCatalog
        note: 隐藏目录和缺少 _docs/__Project.md 的目录被过滤
    resolveProject()
      [x] 防止路径穿越
        in: project name
        out: ProjectPath or empty
        note: 空值、分隔符和 .. 被拒绝

  domain Compiler
    loadProject()
      [x] 装载并编译项目
        in: ProjectRequest
        out: ProjectSnapshot
        note: source、FlowIR、文档模型和 diagnostics 同时闭合

  domain PresentStore
    readPresent()
      [x] 读取当前会话
        in: PresentPoll
        out: PresentView
        note: pending/done/empty 均返回一致结构
    answerPresent()
      [x] 校验并推进回答
        in: PresentAnswer
        out: PresentView
        note: 旧 questionId、非法 choice 与空自定义文本被拒绝

  domain McpServer
    serveValidate()
      [ ] validate_project 委托 Compiler 并在通过后刷新 UI
        in: ValidationRequest
        out: ValidationResult
        note: 失败不发布 project-update
    servePresent()
      [ ] present 委托 PresentStore 阻塞等待
        in: PresentAsk
        out: PresentBundle
        note: 超时与替换会话必须结束等待
