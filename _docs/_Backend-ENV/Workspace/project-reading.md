# 项目读取

实现 Interface：`listProjects()`、`loadProject()`、`validateProject()`

## 按 JSON 入口发现和读取项目

- 项目目录必须包含 `_docs/project.json` 才会出现在项目目录列表中。
- 项目读取使用 JSON 生成 Alpha 1.1 快照，并将结构校验问题附在快照中。
- 快照携带项目 JSON 中可选的 `versionLabel` 作为 `projectVersionLabel`；它是项目自己的工具栏标签，与固定的 Alpha 1.1 App Bridge 协议版本无关。
- 项目切换和重复读取不共享上一次请求的项目数据。

## 验证项目路径并报告错误

- 项目名称不接受路径分隔符或上级目录跳转。
- 项目目录符号链接目标必须留在 projects 根目录内。
- 非法名称、缺少 JSON 入口和 JSON 读取失败分别返回明确状态，不伪造空快照。
