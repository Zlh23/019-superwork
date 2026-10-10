# Domain Catalog

实现文件：`Backend ENV/src/projects.ts`、`Backend ENV/src/Catalog/catalogRoot.ts`

## 简介

Catalog 负责项目发现和路径安全。它只承认 projects 根目录下包含 `docs/__Project.md` 的目录。

## to do

不维护跨调用状态。每次调用都从文件系统重新枚举或重新校验路径。

## 历史

（暂无）

## 边界

负责 `listProjects()`、`safeProjectDir()` 和错误转换；不读取项目正文，不解析 controlled-flow。

## 实现契约

### 目标与不变量

- Catalog 是项目身份与本地路径之间的唯一边界。
- `catalogRoot.ts` 只定义整个 Domain 共享的 projects 根目录；内部设计通过它共享根，不重复定义根目录。
- `projects.ts` 只作为 Domain 集合出口，不承载项目发现或路径校验逻辑。
- 返回的项目必须是 projects 根目录的直接子目录，并且存在 `docs/__Project.md`。
- 用户输入永远不能直接成为文件系统路径；失败必须转成可展示诊断。

### 内部模型

项目候选由根目录、显示名称、规范化绝对路径和有效性诊断组成。Catalog 不缓存目录内容，
因此磁盘是每次调用的事实来源。

### 执行管线

先规范化输入，再验证目录边界和 Project 标志文件；列表流程对每个直接子目录执行同一规则，
最后稳定排序并汇总读取错误。

### 策略与约束

拒绝绝对路径、分隔符、空名称和 `..`。不能因为单个坏目录让整个列表不可用，也不能把主机绝对路径暴露给 UI。

### Interface 落地

`listProjects()` 使用统一候选规则生成 `ProjectCatalog`；`resolveProject()` 对单个名称执行同一安全规则并返回 `ProjectPath`。
