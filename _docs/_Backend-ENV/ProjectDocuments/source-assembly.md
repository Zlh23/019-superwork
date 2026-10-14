# 文档源装配

实现 Interface：`readProject() → {{ProjectDocumentModel}}`

实现文件：`Backend ENV/src/ProjectDocuments/readProject.cjs`、`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs`、`Backend ENV/src/shared/controlledFlowText.cjs`

`loadProjectSource.cjs` 把分散的 Project、Bridge、Environment 与 Domain 声明装配成唯一编译输入；装配只合并已有事实，不猜测缺失语义。Controlled Flow 围栏和缩进识别由 Backend shared 的纯文本辅助函数提供；ProjectDocuments 和 Compiler 共同消费这个叶子模块，不互相依赖。

## 文件发现

Project 的 `declare environment` 决定 Environment 文档；只读取嵌套的 `_X-ENV/_X-ENV.md`。每个 Environment 目录下的 `Domain/Domain.md` 提供对应公开 Interface 的受控流程体。平铺 Environment 文件不再是输入格式。

## 合并规则

- Project 中的 Environment 声明块只用于定位，最终 source 不重复保留这些壳。
- Environment 的 Domain、Event 和 Interface 声明必须来自受控流程；Domain 目录中的内部设计只为已声明 Interface 提供实现体。
- Domain 文件只能给已声明 Interface 填入 body；不能暗中增加新的公开 Interface。
- Bridge、Environment 和 Project stage 按固定顺序拼接。
- 缺文件或缺 controlled-flow 围栏立即报错，不用空块继续编译。

## 伪代码

```pseudo
readProject() → {{ProjectDocumentModel}}
  $ 读取 __Project.md 中的 Environment 与 Bridge 引用，装配唯一 source : loadProjectSource.cjs
  $ 读取并投影 Project、Environment、Domain、Type、测试与内部设计模型 : readProject.cjs
  $ 将 source 与文档模型组合为 ProjectDocumentModel : readProject.cjs
```

## 重构目标与实现迁移

该设计承担：定位并读取正式 Project/Bridge/Environment/Domain 文件，装配唯一 Controlled Flow source 并组合外层文档模型。

### 目标契约

以统一 ProjectDocumentModel/documentFacts 为输出边界，准确划分 source assembly 与 document projection；将伪代码阶段映射到真实模块。补缺 Environment/Bridge/Flow fence 失败与固定拼接顺序测试；核实本设计的 helper；涉及相邻 document-projection 认领的重复函数时由主 Agent处理连接或分配 [document-projection](document-projection.md)，不在此卡越界合并；维护性去重不是默认必做项。

### 审查基线与实现差距

`readProject.cjs` 组合 `loadProjectSource()` 与 `loadWorkspaceDocs()`；文档把阅读投影误归给它，而实际投影在 `loadWorkspaceDocs.cjs:479-570`。`loadProjectSource.cjs:246-274` 已实现缺文件错误及 Bridge→Environment→Project stage 固定拼接，但缺少这些失败/顺序的直接测试；`envDirForFile` 在同 Domain 两处逐字重复。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

输入模型契约先由 ProjectDocuments/Workspace 结构确认；不在此重写 Markdown 解析器或改变支持的文件格式。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

缺失输入失败、固定顺序、声明壳剔除都由有效直接测试保护；实现认领准确且没有不经行为比对的去重。运行 Backend ProjectDocuments tests 和 typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。
