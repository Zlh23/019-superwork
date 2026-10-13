environment Backend ENV
  pretest Node 服务监听 9765
  pretest projects 根目录可读
  pretest 非法项目名被 safeProjectDir 拒绝

  domain Workspace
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

  domain Gateway
    serveValidate()
      [x] validate_project 委托 Compiler 并在通过后刷新 UI
        in: ValidationRequest
        out: ValidationResult
        note: 失败不发布 project-update
