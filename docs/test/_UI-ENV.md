environment UI ENV
  pretest 浏览器能打开工作台
  pretest SVG 与 ResizeObserver 可用

  domain Layout
    showCatalog()
      [x] 显示项目列表
        in: ProjectCatalog
        out: selector options
        note: 列表错误可见
    updateWorkspace()
      [x] 请求并处理项目
        in: selected project name
        out: WorkspaceProject
        note: loading、URL、失败与成功状态闭合
      [x] 接纳快照并恢复 ViewState
        in: ProjectSnapshot
        out: 同名重载恢复折叠/展开/焦点；换项目或无存档时默认首 Stage/tab
        note: 相对当前 FlowIR 消毒；localStorage 键按项目名
      [x] 接纳后工作台重绘
        in: WorkspaceProject + ViewState
        out: 左卡片文档 + 右卡片概览/图槽读同一快照
        note: 内部接纳步骤只写状态；不 Call Diagram.render* / Floating.runPresent
      [ ] 刷新或 SSE 后视图仍在
        in: 已折叠 ENV / 展开 Interface / 已调分栏比例
        out: 重载后同一 ViewState；左右卡片与右三层比例保留
        note: 项目 loading 中壳不消失
    renderDocs()
      [x] 渲染 Environment/Domain 知识
        in: EnvironmentDoc + DomainDoc + Types
        out: 左卡片可导航面板
        note: Project 正文在右上概览；伪代码虚线指 expand 锚点

  domain Diagram
    renderStageMap()
      [x] 渲染 Stage 拓扑
        in: FlowIR
        out: StageMap SVG
        note: ELK 只做几何；宿主为 Layout 右卡片 STAGES
    renderSequence()
      [x] 渲染当前时序与 overlay
        in: FlowIR + ViewState
        out: sequence SVG + Stage IO / 展开锚点 overlay
        note: 只关心怎么画自制图；折叠、展开、morph、fit 不改变语义
      [x] Plan 激活控制脊
        in: Agent interface → Request → Result；Compiler Request → Result → Snapshot；Layout Update 请求的 Snapshot 回程
        out: Agent 根 lit + await、Compiler 两段 lit；Layout 回程使用真实调用者端点
        note: L3 明确端点；L4 不按距离猜测，也不为内部接纳创建接口
      [x] 激活 reveal 与光点同步
        in: Build → Plan Stage 切换
        out: lit 由光点进度逐帧拉开，await 随光点 Y 增长

  domain Floating
    runPresent()
      [x] 自适应轮询并答题
        in: PresentPoll / Human answer
        out: PresentAnswer
        note: pending 800ms，idle/error 退避且单请求在途
      [x] 正中浮层显示会话
        in: PresentView
        out: question/result/error overlay
        note: 原 PresentBar；自定义答案在预设选项之后
