# 源码批注读取与选择规则

实现 Interface：`validateSourceAnnotations() → {{AnnotationRuleResult}}`、`validateAnnotationSelection() → {{AnnotationRuleResult}}`

参数定义见 Backend Types。旧 `readAnnotations()`/`selectAnnotation()` 只记录为迁移来源，不再作为目标读写 API。

实现文件：`Backend ENV/src/DesignReview/sourceRules.ts`、`Backend ENV/src/DesignReview/store.ts`、`Backend ENV/src/DesignReview/targetValidation.ts`

`store.ts` 与 `targetValidation.ts` 是本设计当前保留的 legacy 实现，供尚未迁移的消费者使用；本次 D-01 只新增纯规则接口，不改写/删除 legacy behavior。`annotationRoute.ts` 是现有路由迁移来源，目标 handler 唯一归 Gateway/G-02；D-01 不修改该路由。来源和目标阶段分别记账，不能由两个 Domain 同时改同一 handler。

批注标记与完整批注记录是项目编译源码 Markdown 文件的一部分：原文旁写 `<!-- workspace-annotation: <key> -->`，同一文件下方写 `workspace-annotations` YAML block，包含版本、annotation key、anchorText、正文、方案与 `selectedSolutionId`。只适用于 ProjectDocuments 实际装配为 Compiler 输入的 Project/Bridge/Environment/Domain source 文件，不扫描内部设计、测试或其他 Markdown。key 在项目内唯一，仅连接 marker 和 record；anchorText 必须精确匹配 marker 后的原文。Agent 用普通文件编辑修改这些内容，不调用 MCP 提交/清空批注。ProjectDocuments 持有文件读取、source map、候选记录更新和原子提交；Compiler 持有源 byte range 到当前 Flow 逻辑行的映射；Workspace 组合这些能力；DesignReview 只校验批注记录/方案选择规则，不另存进程内权威 AnnotationSet。

## 生命周期

1. ProjectDocuments 读取源文件中的 marker 和专用批注区记录；Compiler 校验唯一关联并将其解析为当前原文/视图位置。
2. Workspace 组合源文件、编译投影和 DesignReview 规则，形成 App Bridge `GET /api/annotations` 返回的 AnnotationView；该视图不另建 AnnotationSet。
3. Agent 增删改批注通过普通源码编辑完成；编译器拒绝重复/丢失/孤立 marker/key、错位 anchorText 和无效方案引用，不 fuzzy-match 到新内容。
4. UI 经 App Bridge 读取当前 ProjectSnapshot 的 AnnotationView；`sourceRevision` 是全部编译源文件路径与原始字节的非空内容指纹，即使没有批注也非空。选择方案时提交 revision、annotationKey 和 solutionId。
5. Workspace 重新读取并校验当前源文件，DesignReview 验证选择，ProjectDocuments 只改对应批注记录并原子提交；冲突/错误不得覆盖原文件。
6. 批注随源码持久保存；不依赖进程内 AnnotationSet 生命周期。

## 失败边界

marker/key 重复、marker 无对应记录、记录无 marker、anchorText 不精确匹配、批注正文/方案字段无效或选择引用不存在方案时，Compiler/DesignReview 必须返回精确诊断，不生成暗标签。方案写回若 sourceRevision 已变化则拒绝并要求刷新；候选记录经校验、候选编译成功且 revision 仍匹配后才原子提交。UI 不提交像素坐标或编译节点 ID 来定位批注。

ProjectDocuments 负责 marker/YAML 结构、key 唯一与 source byte range 的结构诊断；Compiler 负责将编译语义源范围映射到当前 Flow target；DesignReview 仅校验语义记录。记录规则固定为：kind 为 `debug|description`；severity 为 `note|suggestion|warning`；placement 为 `auto|top|right|bottom|left`；message 非空；可选 title 若提供则非空；solutions 为数组，每项 id/title 非空、id 在该批注内唯一，可选 description 若提供则非空；description 批注不得有 solutions；selectedSolutionId 为 null 或引用该记录现有 solution id。结构/marker/YAML/key/anchor 错误由 ProjectDocuments 负责，不在本卡重复实现。`validateSourceAnnotations(records)` 对有效形状逐记录累计语义诊断，诊断带 sourceFile 与 annotation key，返回 `AnnotationRuleResult`，不得抛异常或改写输入。`validateAnnotationSelection(records, annotationKey, solutionId)` 要求目标 key 唯一存在；非 null 的选择只允许 debug 批注且必须匹配其 solution id；null 表示清除且对唯一存在的任意 kind 均有效。输入错误以 `AnnotationRuleResult` 返回，不抛异常。两个函数均为纯函数，不读取 sourceRevision、不访问文件/Store/Compiler、不保存选择状态。Workspace 负责 revision 冲突和用例顺序。

## 当前实现差异

当前实现仍将批注集合保存在 `store.ts` 的进程内 Map，并用 `flowElementId`/`stepId` 校验旧 target；这是待迁移的历史事实。目标中不再以这些编译/显示 ID 为批注身份。CallNode/step/sequence 行的 ID 只用于当前编译及图形内部关联；源码 marker/key 与相邻原文才是批注锚点。

## 伪代码

```pseudo
validateSourceAnnotations() → {{AnnotationRuleResult}}
  $ 对每条 SourceAnnotationInput 校验批注字段枚举、正文、方案唯一性与选择引用；诊断带 sourceFile/key : sourceRules.ts

validateAnnotationSelection() → {{AnnotationRuleResult}}
  $ 定位唯一源码 key，验证非描述注释的当前 solution；null 表示清除，不读写源文件 : sourceRules.ts
```

当前实现中 `replaceAnnotationSet` 与 `clearAnnotationSet` 是 Store 操作，Gateway 直接导入；这是待迁移的当前实现事实，不是目标跨域契约。原 MCP annotation/clear/read-selection 工具不再作为批注编辑入口。

## 本次 D-01 任务边界

本次新增并验证上述两个纯规则接口及其直接测试，更新本设计与唯一源码归属。保留 `store.ts`、`targetValidation.ts`、`annotationRoute.ts` 及其现有消费者；它们是待迁移事实，不作为本次新接口，也不由 D-01 删除或重写。`annotationRoute.ts` 归 Gateway/G-02 接手；legacy Store 的最终退役须等 G-01/G-02/G-03/G-06 所有消费者完成迁移后，另以 D-01 同设计增量验收。禁止触碰 Gateway/Workspace/Compiler 私有实现或 App Bridge DTO/status。

## 重构目标与实现迁移

该设计承担：对源码产生的批注记录执行纯语义不变量及方案选择校验。源码身份与存储由 ProjectDocuments 持有；source range 到当前投影位置由 Compiler 负责；快照读取、修订冲突、候选编译及提交顺序由 Workspace 编排；Gateway 只适配 HTTP/MCP 协议。

### 目标契约

定义记录字段/方案验证和 Human 选择合法性；不定义 marker/YAML 解析、Compiler source map、文件写入、HTTP status 或 MCP 回执。DesignReview 不持有独立 AnnotationSet。Agent 通过普通文件编辑修改源码；App Bridge 读取编译视图，选择用例由 Workspace 检查 revision、构造/编译候选并让 ProjectDocuments 原子提交。旧 MCP submit/clear/read-selection 契约各自迁移或退役。CallNode/step ID 不是批注身份。

### 审查基线与实现差距

当前 Store 在 `sets.set()` 前校验并原子替换，MCP adapter 负责当前快照 target 闭合；这些实现事实将随源码批注模型迁移。新设计须明确记录/marker 唯一性、源修订冲突、候选编译验证、原子写入和 Human 选择持久化规则。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

[call-structure](../Compiler/call-structure.md) 已确认 CallNode/step ID 不是批注身份。Compiler 源位置模型由 C-06 parser ranges → C-01 CallStructure propagation → C-04 Flow target projection 串联；ProjectDocuments 提供原始到 assembled source map 与更新候选。当前 `annotationRoute.ts` 仍由 DesignReview 保留为迁移来源；G-02 唯一负责将 handler 移入 Gateway。旧 Store/AnnotationSet 仅在 G-01/G-03/G-06/G-02 所有旧消费者和路由迁走后，通过同一 D-01 设计增量退役。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

DesignReview 对记录字段/方案引用规则有直接测试；Workspace/ProjectDocuments 候选源文件提交有原子失败证据；App Bridge 选择写回和编译刷新通过实际协议测试。运行对应 Backend tests 和 typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 本轮交付记录（2026-10-14，D-01）

- 实际变更：新增 `Backend ENV/src/DesignReview/sourceRules.ts`（纯规则实现）与 `Backend ENV/test/annotation/sourceRules.test.mjs`（直接测试）。未改动 `store.ts`、`targetValidation.ts`、`annotationRoute.ts`、共享 types、Environment、Workspace、Gateway 或执行台账。
- 实现两个声明的纯接口：`validateSourceAnnotations(records)` 与 `validateAnnotationSelection(records, annotationKey, solutionId)`，均返回 `AnnotationRuleResult`（`{ok, diagnostics}`）。
- 记录语义规则：kind 为 debug/description；severity 为 note/suggestion/warning；placement 为 auto/top/right/bottom/left；message 非空（trim 后）；可选 title 若提供则非空；solutions 为数组，每项 id/title 非空、id 在批注内唯一、可选 description 若提供则非空；description 批注不得含 solutions；selectedSolutionId 为 null 或引用该记录现有 solution id。逐记录累计诊断，每条带 sourceFile 与 annotation key。
- 选择规则：目标 key 须唯一存在（缺失/歧义为失败）；null 表示清除，对唯一匹配的任意 kind 均有效；非 null 选择只允许 debug 批注且须匹配其 solution id。两函数均不读写文件/sourceRevision/Store/Compiler，不改动输入，畸形直接输入返回失败结果而不抛异常。
- 新增测试覆盖：各枚举、必填/非空字段、可选字段、重复 solution id、description-with-solutions、selectedSolutionId 合法/非法、多诊断累计带 sourceFile/key、缺失/歧义 key、合法/非法选择、null 清除、畸形输入、输入不可变性。
- 验证：Cursor 未运行测试、typecheck 或全量套件；未主张验收，由主 Agent独立复核。
