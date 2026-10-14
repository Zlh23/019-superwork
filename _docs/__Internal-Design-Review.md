# My AI Workspace 内部设计与实现审查

## 审查基线

- 项目：My AI Workspace，Controlled Flow 文档编译与浏览工作台。
- 仓库：`/home/zlh/projects/010-my-ai-workspace`
- 分支：`alpha-1.0.001-app-bridge`
- HEAD：`a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`
- 审查开始日期：2026-10-14
- 审查范围：只读审查设计、实现、类型、已有测试和直接调用边界；不实施重构，不修改正式设计/功能/测试，不运行测试，不提交或推送。
- 工作区已有未提交改动（审查开始前复核，原样保留）：
  - `Backend ENV/src/FileRules/validateDocumentRules.cjs`
  - `Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs`
  - `_docs/_Backend-ENV/FileRules/documentation-contract.md`
- 对上述差异的审查处理：按当前工作区状态记录；涉及设计时与 HEAD 基线区分，不归因成审查过程产生的变更。
- 项目上下文来源：`_docs/__Project.md`、`_docs/__Architecture.md`、三个 Environment 入口、全部 Domain 主文档、Domain 类型文档及 `_docs/_Backend-ENV/shared-contracts.md`。

## 结论等级与证据规则

- **清晰可维护**：设计职责、文档、实现、类型、测试与依赖边界有充分证据表明相互一致。
- **存在一般改进项**：存在有证据支持的维护性问题或覆盖缺口，但没有阻塞该设计理解或形成已证实的严重契约/边界破坏。
- **有阻塞性问题**：关键职责/契约无法闭合，或有证据表明严重行为、公开边界或兼容问题需要决定后才能确认设计。
- 发现严重程度使用：阻塞、高、中、低；未证实项标为“疑点”。每条发现记录路径、行号、证据和影响。未运行的测试不得表述为通过；未搜索到调用者、名称相似本身不足以证明代码废弃或重复。

## 覆盖进度

- 基线清单：Backend 22、UI 17、Agent 2，共 41 份内部设计。
- 已完成并经主 Agent 复核：41 / 41。
- 未完成：0 / 41。
- 清单复核：下列清单路径与仓库中的 Environment/Domain 设计目录相符；主文档、入口文档、类型汇总和重构路线图不计入审查单元。

## 审查清单

### Backend ENV（22）

#### Workspace

- [x] `Workspace/project-workflows.md` — 已完成；详见下方审查记录。

#### ProjectDocuments

- [x] `ProjectDocuments/source-assembly.md` — 已完成；详见下方审查记录。
- [x] `ProjectDocuments/document-projection.md` — 已完成；详见下方审查记录。

#### FileRules

- [x] `FileRules/controlled-flow.md` — 已完成；详见下方审查记录。
- [x] `FileRules/document-format.md` — 已完成；详见下方审查记录。
- [x] `FileRules/documentation-contract.md` — 已完成；详见下方审查记录。
- [x] `FileRules/source-layout.md` — 已完成；详见下方审查记录。
- [x] `FileRules/source-ownership.md` — 已完成；详见下方审查记录。

#### Compiler

- [x] `Compiler/call-structure.md` — 已完成；详见下方审查记录。
- [x] `Compiler/compile-pipeline.md` — 已完成；详见下方审查记录。
- [x] `Compiler/compiler-entry.md` — 已完成；详见下方审查记录。
- [x] `Compiler/flow-projection.md` — 已完成；详见下方审查记录。
- [x] `Compiler/semantic-validation.md` — 已完成；详见下方审查记录。
- [x] `Compiler/syntax-resolution.md` — 已完成；详见下方审查记录。

#### DesignReview

- [x] `DesignReview/annotation-session.md` — 已完成；详见下方审查记录。

#### Gateway

- [x] `Gateway/annotation-tool.md` — 已完成；详见下方审查记录。
- [x] `Gateway/app-bridge.md` — 已完成；详见下方审查记录。
- [x] `Gateway/clear-annotation-tool.md` — 已完成；详见下方审查记录。
- [x] `Gateway/json-rpc-surface.md` — 已完成；详见下方审查记录。
- [x] `Gateway/migration-ownership.md` — 已完成；详见下方审查记录。
- [x] `Gateway/read-annotation-selections.md` — 已完成；详见下方审查记录。
- [x] `Gateway/validate-tool.md` — 已完成；详见下方审查记录。

### UI ENV（17）

#### Layout

- [x] `Layout/framework-entry.md` — 已完成；详见下方审查记录。
- [x] `Layout/workbench.md` — 已完成；详见下方审查记录。

#### Context

- [x] `Context/project-context.md` — 已完成；详见下方审查记录。
- [x] `Context/project-selection.md` — 已完成；详见下方审查记录。

#### Documents

- [x] `Documents/design-distribution.md` — 已完成；详见下方审查记录。
- [x] `Documents/docs-surface.md` — 已完成；详见下方审查记录。
- [x] `Documents/interface-pseudocode.md` — 已完成；详见下方审查记录。
- [x] `Documents/source-tree.md` — 已完成；详见下方审查记录。

#### Diagram

- [x] `Diagram/flow-animation.md` — 已完成；详见下方审查记录。
- [x] `Diagram/geometry-control-scene.md` — 已完成；详见下方审查记录。
- [x] `Diagram/geometry-stage-map.md` — 已完成；详见下方审查记录。
- [x] `Diagram/overlay-routing.md` — 已完成；详见下方审查记录。
- [x] `Diagram/sequence-flow.md` — 已完成；详见下方审查记录。
- [x] `Diagram/stage-map.md` — 已完成；详见下方审查记录。
- [x] `Diagram/view.md` — 已完成；详见下方审查记录。

#### Review

- [x] `Review/annotation-surface.md` — 已完成；详见下方审查记录。
- [x] `Review/notification-surface.md` — 已完成；详见下方审查记录。

### Agent ENV（2）

#### Agent

- [x] `Agent/plan-iteration.md` — 已完成；详见下方审查记录。
- [x] `Agent/build-from-plan.md` — 已完成；详见下方审查记录。

## 逐设计审查记录

### Backend ENV → FileRules → `source-ownership.md`

- **文档路径：** `_docs/_Backend-ENV/FileRules/source-ownership.md`
- **职责与实现范围：** `prepareSourceOwnership()` 经 FileRules facade 展开并验证 owner 声明、回填真实文件路径/行数、返回同请求传递的 opaque context；实现包括 facade、包装、归属索引、Workspace 准备调用及相关测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；三处原有未提交差异与本轮新报告分开，均未改动。所有测试仅静态查看，未运行。

#### 发现

1. **低｜实现文件清单未列包装层（已证实）**：`source-ownership.md:5` 列出 `public.cjs` 和 `sourceOwnership.cjs`，实际 facade 经 `Backend ENV/src/FileRules/validateDocumentRules.cjs:206-209` 的 `prepareSourceOwnership()` 包装调用 `buildSourceOwnershipIndex()`。影响：单读设计无法定位完整入口调用链。
2. **中｜源码路径与行数投影测试为空断言（已证实；与 document-projection/source-layout 记录交叉引用）**：`Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs:136-190` 直接调用 `loadWorkspaceDocs()` 后遍历 `resolvedImplementationFiles/Stats`；这些字段由 `sourceOwnership.cjs:143-194` 经 `prepareWorkspaceModel()` 回填，而该两项测试没有调用准备阶段。因此相关循环为空。`:192-211` 的另一个用例会调用准备过程，提供部分真实路径覆盖，但不覆盖前述两项断言。
3. **低｜三个硬错误分支缺少直接负例（已证实的静态测试缺口）**：`sourceOwnership.cjs:153-157`（非法实现路径）、`:159-162`（认领文件不存在）、`:108-110`（测试文件位于 `src/`）未找到通过本实现直接触发的负例测试。影响：这些规则有实现但缺针对性回归保护。
4. **疑点｜opaque context 依赖调用方自律**：`sourceOwnership.cjs:205-207` 返回含 `owners`、canonical path map 等内部字段的对象字面；类型 `_docs/_Backend-ENV/FileRules/types.md:3-14` 约定 Workspace 不检查/序列化上下文，且 architecture 测试限制 Workspace 导入 internals。没有行为问题证据；需决定契约是否继续采用约定保护。

#### 文档、实现、类型、测试与边界核对

- `SourceOwnershipInput` 字段与 `public.cjs` 解构及 Workspace 生产调用一致；生产调用 `prepareWorkspaceModel.cjs` 设置 `enforceDomainLayout: true`。
- `SourceOwnershipContext` 在类型上声明 opaque；Workspace 在同一请求中仅传给 `validateDocumentRules()`，未在生产调用点读取内部字段。返回值当前实际可检查其内部结构，但无证据显示调用方这么做。
- 主文件认领、精确/glob 重叠、跨 Environment/Domain、根 `src`、未知 Domain、shared 唯一认领、框架薄清单等主要负例有静态测试。glob-glob 直接测试缺口与符号链接/布局契约项已在 `source-layout.md` 的记录中，不在本条重复作为独立发现。
- `public.cjs` 对外仅提供文档中声明的三项操作；Workspace 只通过 facade 调用。测试直连实现属于单元测试，不据此判为生产越界。
- 未发现有证据可宣告删除的重复/废弃实现；包装函数是设计调用链的一部分。

#### 后续事项

- 将 `validateDocumentRules.cjs` 包装层纳入实现文件认领说明。
- 修正行数/路径投影测试的空断言，并为三个错误分支补直接负例；本轮不改/不运行测试。
- **待用户决定**：是否接受 opaque context 仅由类型文档、Workspace 自律和 import 门禁共同保护，还是需要运行时机制隔离内部字段。

### Backend ENV → FileRules → `documentation-contract.md`

- **文档路径：** `_docs/_Backend-ENV/FileRules/documentation-contract.md`
- **职责与实现范围：** 定义 `validateDocumentRules()` 的输入、ProjectDocuments/FileRules/Workspace 分工和诊断执行机制；此次审查分别核对 HEAD 与预存工作区改动、documentFacts 生产/消费、FileRules facade、Workspace 调用及现有测试。
- **结论：** 存在一般改进项（仅对当前工作区版本；无阻塞）。HEAD 版本仍有对 ProjectDocuments 私有解析器的跨 Domain 导入，工作区改动正针对该问题。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`。本设计文档和对应源码/测试均有审查前未提交改动；本轮仅审查并记录，未改动。未运行测试或构建。

#### HEAD 与工作区对照

- HEAD 版 `validateDocumentRules.cjs` 直接导入 `ProjectDocuments/loadWorkspaceDocs.cjs`、`loadProjectSource.cjs`、`extractInterfaceBodies.cjs` 的私有解析辅助函数，并在 FileRules 内重新提取声明、简介和伪代码签名。
- 工作区版删除这些导入，从 Workspace 传入的完整 `workspace` 读取 `documentFacts.environmentDeclarations` 与 `designPseudoInterfaces`，简介读取 `document.reading.intro`。保留 Markdown 伪代码围栏存在性检查，用于区分“缺伪代码围栏”与“缺 Interface 体”诊断；必需 facts 缺失或结构非法时 fail-closed 抛出模型不变量错误。
- 工作区版文档新增完整 `ProjectDocumentModel` 输入、原始事实与合并阅读投影的区别、documentFacts 不进入 UI 响应/App Bridge 等契约；测试新增 facts 消费、投影/声明分离及 fail-closed 行为用例。
- Cursor 对照 ProjectDocuments 现有 facts 解析和 HEAD 旧解析路径后，认为同一合法输入上的规则诊断保持不变；当前审查未运行测试，不能把静态等价检查写成执行验证结果。

#### 发现

1. **低｜HEAD 跨 Domain 私有导入（工作区改动已消除）**：HEAD 的 `Backend ENV/src/FileRules/validateDocumentRules.cjs:10-12` 导入 ProjectDocuments 私有解析器；当前工作区删除这些 import。工作区边界符合本设计目标，HEAD 不符合该目标。此差异为审查前已有改动，不是本次审查产生。
2. **低｜共享 Architecture 文档尚未同步（HEAD 与当前工作区方向不一致）**：`_docs/__Architecture.md:28`（HEAD）描述 FileRules 向 ProjectDocuments 读取文档表达辅助函数；当前工作区设计已改为 Workspace 传递 documentFacts，FileRules 不直接调用解析器。影响：若工作区契约成为正式状态，架构上下文描述需要复核/同步；本项设计审查不改相邻文档。
3. **疑点｜模型不变量异常与“诊断行为不变”的措辞边界**：工作区 `validateDocumentRules.cjs:216-235,353-355` 对缺失/非法 facts 使用 `throw`，不返回 `{ok, errors, warnings}` 中的错误项；新增测试以 `assert.throws` 验证。计划明确要求缺失必需 facts 不得静默跳过并先上报，但契约同时称不改变规则/诊断行为。若“诊断”指合法模型上的规则输出，二者不冲突；若包含内部模型错误通道，则需明确。当前认定为可接受的 fail-closed 选择，但仍需契约边界确认。
4. **信息｜测试直连内部实现**：新增测试直接调用 ProjectDocuments `readProject()` 和 FileRules `validateDocumentRules()`。这是测试为验证模块交互而使用实现入口，不构成 Workspace 生产调用的跨域私有依赖。
5. **待核对的提交状态记录**：Refactoring 计划存在将 BND-03 相关工作记为已完成/已推送的状态描述，而当前三个 FileRules 文档/实现/测试改动仍是工作区未提交。审查无法据此推断提交归属，须核对记录对应的具体提交与后续工作区变更。

#### 文档、实现、类型、测试与边界核对

- 当前工作区调用链为 ProjectDocuments `readProject()` → Workspace 持有完整 workspace 与 request-local ownership → FileRules facade → `validateDocumentRules()`；FileRules 不重新装配 Controlled Flow，不调用 ProjectDocuments/Compiler 私有实现。
- `documentFacts` 由 `loadWorkspaceDocs.cjs` 根级产出，包含原始 Environment 声明与内部设计伪代码签名；工作区 FileRules 消费相应字段，且不把 facts 放入 `ProjectSnapshot.environments`/App Bridge。类型与字段生产路径对应。
- 对合法输入，工作区实现保留原始声明规则、简介规则和伪代码签名认领规则；围栏存在性仍由文档 Markdown 检查。新增工作区测试覆盖这些输入和异常条件，但均未运行。
- FileRules 公共调用从 `public.cjs` facade 进入。 HEAD 版私有依赖与当前改动方向已在发现 1 区分。
- 三处原有未提交差异保持原样；`_docs/__Internal-Design-Review.md` 是本轮新增的报告文件，不属于本设计实现。

#### 后续事项

- **待用户决定/确认**：是否把缺失 documentFacts 视为内部模型错误并继续通过异常通道 fail-closed；若确认，正式契约应明确其不属于普通规则诊断输出。
- 在后续集成审查时核实 `_docs/__Architecture.md:28` 是否需要按最终采用的输入方向更新。
- 核对 Refactoring 进度记录中已完成提交与当前未提交改动的关系；本轮不提交、清理或重置任何差异。

### Backend ENV → FileRules → `source-layout.md`

- **文档路径：** `_docs/_Backend-ENV/FileRules/source-layout.md`
- **职责与实现范围：** 规定文档根、Environment 的 `src/` 结构、测试/运行时代码隔离、源码唯一认领及 Domain/Environment 边界；实现闭环覆盖 FileRules 索引与校验、源码类型、直接 Workspace 调用及相关测试。
- **结论：** 存在一般改进项（非阻塞）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；锚点本体无差异。三处原有 FileRules 工作区差异继续保留；对 `validateDocumentRules.cjs` 的引用注明工作区状态。未运行测试或构建。

#### 发现

1. **低｜裸 `docs` 目录禁令没有机械执行或测试（已证实）**：`_docs/_Backend-ENV/FileRules/source-layout.md:5` 禁止项目自有目录使用裸 `docs` 名称；审查未在 FileRules 实现或测试中找到相应检查/断言。影响：该规则依赖人工遵守，没有回归保护。
2. **低｜缺 glob-glob 重叠直接负例（已证实的测试缺口）**：`source-layout.md:37` 要求精确路径、glob/精确路径和两个 glob 的重叠都拒绝。`Backend ENV/src/FileRules/sourceOwnership.cjs:152-177` 将认领模式展开后按 canonical path 判重，机制覆盖三种组合；`validateWorkspaceDocs.test.mjs:265-292` 仅有精确路径与 glob 重叠用例。影响：glob-glob 情况没有直接回归断言。
3. **低｜无 owner 源码缺直接负例（已证实的测试缺口）**：规则见 `source-layout.md:37`；当前 `Backend ENV/src/FileRules/validateDocumentRules.cjs:430-436` 拒绝未认领源码。Cursor 未找到对应直接负例；该引用在未提交工作区版本中，HEAD 与工作区需区分。影响：行为由全仓当前无错误等间接证据保护，针对性回归保护不足。
4. **低｜符号链接处理未写入本设计契约（已证实）**：`sourceOwnership.cjs:20-38` 在枚举源码时跳过 symlink，`canonicalPath()` 在 `:41-48` 使用 `realpathSync()`；仓库的 `Backend ENV/_docs` 与 `UI ENV/_docs` 本身是指向根 `_docs` 的 symlink。影响：实现行为存在，但边界契约没有说明链接文件/目录如何参与枚举与唯一归属。
5. **信息｜Domain 目录规则受选项门控**：`source-layout.md:20` 未说明 Domain 布局检查受 `enforceDomainLayout` 选项控制；生产调用以 `true` 启用（`Workspace/prepareWorkspaceModel.cjs`），其正式开关细节由相邻 `source-ownership.md` 说明。可能增加单读本设计时的歧义，不构成当前生产路径失效证据。
6. **疑点｜`ownerRecords()` 把 Domain 主文件建成 owner 记录**：`sourceOwnership.cjs:71-86` 随后在 `:143-150` 只于其声明认领时拒绝；行为与 Domain 主文件禁止认领的规则一致。变量命名可能使人误读，但没有行为问题证据。

#### 文档、实现、类型、测试与边界核对

- 根部 `src`、`src` 下未知 Domain 目录、Domain 主文件认领、跨 Environment/Domain 认领、shared 唯一归属、框架入口薄代理、测试文件不进入 `src` 等规则均有相应检查和测试证据。Domain 目录检查在生产路径启用。
- `SourceOwnershipInput` 与 FileRules facade 的传入字段吻合；`SourceOwnershipContext` 为 opaque 值，由 Workspace 在请求内透传，没有读取内部索引的跨域调用。
- 精确与 glob 的唯一认领通过展开路径和 canonical path 实施；不同组合的测试详见发现 2。未认领源码的实现有但缺专门负例（发现 3）。
- 根目录禁用根 package/lock/scripts/src 有环境隔离测试；`.next/` 忽略规则在根 `.gitignore` 中存在。没有裸 `docs` 目录规则断言。
- Next `app/` 框架路由作为实现例外由 FileRules 单独检查；本审查只核对其边界，不扩展审查 UI 内部设计。
- 没有发现可据当前证据宣告删除的重复或废弃源码。所有测试覆盖结论均来自静态检查，未执行测试。

#### 后续事项

- 裸 `docs` 规则需决定保留为人工约定，还是补机械检查；本次不实现检查器。
- 为 glob-glob 重叠和无 owner 源码添加有针对性的负例是后续测试建议，本次不改/不运行测试。
- 可在 `source-layout.md` 中记录当前符号链接处理及 `enforceDomainLayout` 门控，但不在审查中修改正式文档。

### Backend ENV → FileRules → `document-format.md`

- **文档路径：** `_docs/_Backend-ENV/FileRules/document-format.md`
- **职责与实现范围：** 定义 Project/Environment/Domain/内部设计/类型/测试文档格式及元数据归属；闭环涉及 FileRules 机械校验、ProjectDocuments 元数据投影、类型、直接 Workspace 调用和现有规则测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca` 与当前工作区差异分别识别；三处原有未提交 FileRules 改动未修改。未运行测试或构建。

#### 发现

1. **低-中｜伪代码文件归属规则缺直接测试（实现已存在）**：`_docs/_Backend-ENV/FileRules/document-format.md:69` 要求逐行 basename 归属并拒绝同名文件歧义；当前工作区 `Backend ENV/src/FileRules/validateDocumentRules.cjs:408-422` 实现同名拒绝和行尾文件名校验。Cursor 搜索现有测试未找到这些拒绝路径的直接断言。注意该实现文件有审查前未提交差异，需把实现现状与 HEAD 分开理解。
2. **低｜内部设计一级标题规则缺直接测试（实现已存在）**：规则见 `document-format.md:57`，当前 `validateDocumentRules.cjs:338` 检查一级标题；搜索测试未找到该诊断的直接断言。
3. **低｜共享架构说明与未提交工作区方向不一致（工作区/HEAD 差异，非已合并事实）**：`_docs/__Architecture.md:28`（HEAD）仍写 FileRules 向 ProjectDocuments 读取文档表达辅助函数；未提交 `documentation-contract.md` 与 `validateDocumentRules.cjs` 已改为 Workspace 传入 `documentFacts`，FileRules 不调用 ProjectDocuments 解析器。影响：若该工作区方向最终采用，架构上下文需同步；本审查不把工作区变更当作 HEAD 已有事实。
4. **疑点｜若干格式要求只有投影、没有机械拒绝**：例如 `document-format.md:28` 的 Environment 固定三级简介，以及 `:116` 的维护状态章节，ProjectDocuments 会解析，但当前证据未见 FileRules 机械拒绝或对应测试。FileRules 文档允许如实报告未覆盖契约，因此目前不能认定违反规则；需澄清“可检查的格式”是否等同于机械检测。

#### 文档、实现、类型、测试与边界核对

- Domain 主文件禁源码认领、内部设计标题/简述/实现载体/伪代码、类型引用及源码认领规则，在 `sourceOwnership.cjs`、`validateDocumentRules.cjs` 和 ProjectDocuments 元数据投影中有相应实现；既有测试覆盖其中多项。
- 伪代码 basename 唯一性和一级标题校验的实现存在，但缺少相应直接回归断言（发现 1、2）。未提交 `validateWorkspaceDocs.test.mjs` 新增的 documentFacts/fail-closed 用例仍属于工作区未合并内容，不视作 HEAD 验证。
- `_docs` 是唯一被 Git 跟踪的真实规则源；Backend/UI 的 `_docs` 目录为指向根文档的符号链接，此项符合唯一规则来源要求。
- 文件规则的执行链为 Workspace 提供阅读模型/上下文、FileRules facade 执行规则。三处未提交文件的改动方向与该工作区契约相符，但 `__Architecture.md` 仍保留 HEAD 的旧边界表述。
- 本次静态审查没有执行任何测试。对无直接测试的规则不声称覆盖通过。

#### 后续事项

- 建议为 basename 行尾认领/同名歧义拒绝，以及内部设计一级标题拒绝补直接测试；当前不新增/运行测试。
- 若 FileRules 的 documentFacts 消费方向被确认，后续应同步评估 `__Architecture.md:28`；本审查不修改该文档。
- **待用户决定**：“每个文件都提供可检查格式”的承诺是否包含所有被解析但未机械拒绝的章节要求。

### Backend ENV → FileRules → `controlled-flow.md`

- **文档路径：** `_docs/_Backend-ENV/FileRules/controlled-flow.md`
- **职责与实现范围：** 作为 Controlled Flow 语言规则的唯一来源，覆盖 Compiler 的语法解析、名称解析、语义校验与逻辑投影，以及 FileRules 机械检查、类型、直接调用和相关测试。
- **结论：** 存在一般改进项；存在待决的规则/行为语义问题。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；三处审查前已有 FileRules 未提交改动均保留，不计入本单位。未运行测试或构建。

#### 发现

1. **中｜规则文档与解析器行为矛盾（已证实）**：`controlled-flow.md:40` 说旧 `phase`/`pretest` 包装块和 `ai`/`human` 角色标题不再由 Compiler 静默剥离；但 `Backend ENV/src/Compiler/flow/internal/parse.cjs:164-170` 仍匹配并直接跳过这些行，不产生对应 AST/诊断。影响：当前解析行为与规则唯一来源的陈述冲突，且 Cursor 未找到针对该差异的测试。
2. **中｜ViewState 文档内部矛盾（已证实）**：`controlled-flow.md:85-89` 把 `focus` 列入 ViewState；`Backend ENV/src/Compiler/flow/types.ts:135-141` 与 Backend types 的 ProjectionViewState 未含 `focus`，而包含可选 `expandedInterface`。影响：文档把 UI Context 状态与 Compiler 投影输入混写。
3. **低｜退役语法枚举残留（已证实的不可达候选）**：Compiler `validatePlan.cjs:33` 的 `ALLOWED_BODY_KINDS` 仍含 `request`，Parser 已没有对应的专用语法节点路径；`parse.test.mjs:69-94` 证明遗留文本不产生 request 节点或消息。可作为后续清理候选，但审查不删除。
4. **疑点｜规则 10 对 `alt/else/opt` 是否要求机械拒绝尚不清楚**：`controlled-flow.md:73` 说当前项目伪代码统一用 `switch/case`，不用 `if/else`、`alt/else` 或 `opt` 表达条件；Parser 仍支持 alt/else/opt 结构，且现有 `validatePlan.test.mjs` 含 alt 用例。若此句是硬性规则，缺少对应检测；若是当前项目书写约定，则实现保留泛化语法并不必然违约。需产品/规则意图确认，不据此判定违规。

#### 文档、实现、类型、测试与边界核对

- 编译管道与 `shared/controlledFlowText.cjs` → Parser → Resolve → Validate/判定 → CallStructure → 投影的实现职责总体一致；Compiler 对外由 `compileFlow.cjs` 与 `flow/project.ts` 提供入口，FileRules 使用其公开 facade。
- 已核对的退役语法证据包括：`request` 不再建专用节点；`tag.out` 作为普通步骤不产生出口；旧 Export cross 会给迁移诊断且不发消息；事件声明缩进处理体有诊断。现有测试对部分行为有直接覆盖。
- 相关测试位于 `Backend ENV/test/lib/flow/` 与 `test/lib/_docs/`；未覆盖项包括发现 1、2 与 4 所述差异/疑点。本轮未运行测试。
- Compiler 内部源码由 Compiler 设计认领，FileRules 三个公开操作经 `public.cjs`；没有发现本设计范围内的跨 Domain 私有导入。
- 只有发现 3 是废弃语法相关实现残留候选；不把它直接写成可删除结论。其余废弃语法是否被正确拒绝须按具体语法证据区分，不能从文档措辞推断。

#### 后续事项

- **待用户决定**：是否把 `phase`/`pretest`/角色标题处理要求视为退役语义并要求诊断，或承认当前静默剥离仍属受支持行为；以及规则 10 是否要求机械禁止 `alt/else/opt` 表达条件。
- ViewState 字段描述与 Compiler 类型/Bridge 投影输入冲突，应由主 Agent核对后在正式文档中作一致性判断；审查阶段不改。
- `request` 枚举项可在后续实现工作中复核是否为无行为影响的死代码；本轮不清理。

### Backend ENV → ProjectDocuments → `document-projection.md`

- **文档路径：** `_docs/_Backend-ENV/ProjectDocuments/document-projection.md`
- **职责与实现范围：** `loadWorkspaceDocs.cjs` 负责把项目文档投影为阅读模型；范围包含认领的解析/类型辅助文件、`documentFacts`、来源行数补充、测试树、Workspace 消费者和现有投影测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；`validateWorkspaceDocs.test.mjs` 当前包含未提交 FileRules 相关段落，按断言归属与已提交部分区分。未运行测试或构建。

#### 发现

1. **中｜行数排序测试存在空断言（已证实）**：`Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs:136-190` 的两个源码归属用例直接调用 `loadWorkspaceDocs()`；`resolvedImplementationFiles` 与 `resolvedImplementationFileStats` 实际由 FileRules `sourceOwnership.cjs` 计算并通过 Workspace 的 `prepareWorkspaceModel()` 补入（实现约 `sourceOwnership.cjs:143-194`，调用见 `Workspace/prepareWorkspaceModel.cjs:10-14`）。前述测试未执行准备过程，排序和真实行数断言的循环为空。影响：锚点要求的 lineCount 排序目前没有有效断言保护。
2. **低-中｜Backend/UI 的 overviewSections 镜像发生语义漂移（已证实）**：`Backend ENV/src/ProjectDocuments/overviewSections.ts:13-14` 只接受“简介/测试”；`UI ENV/src/shared/bridge/ProjectDocuments/overviewSections.ts` 另接受 introduction/intro、tests/Tests/验证。UI 使用镜像，Backend 的 `overviewSections.test.mjs` 覆盖范围不能代表 UI 别名行为。影响：静态文档投影能力在两个 Environment 的副本上不一致；这是待决的统一契约问题，审查不自行选择哪套别名。
3. **低｜文档正文与源码认领范围描述口径不一（已证实）**：`document-projection.md:3` 认领 10 个文件；正文将 `readProject()` 与 `documentFacts` 作为说明对象，而 `readProject.cjs`、`loadProjectSource.cjs` 由 `source-assembly.md` 认领。`documentFacts` 的实际投影部分由本设计认领的 `loadWorkspaceDocs.cjs` 产出。影响：读者需要区分本设计负责的阅读投影与相邻 source-assembly 负责的外层组合。
4. **低｜有导出但未找到消费者的辅助函数（静态搜索结果，未证明可删除）**：Cursor 记录 `structureMeta.cjs` 的 `stripFlowTestsFence`、`stripStructureEntries`，`extractInterfaceBodies.cjs` 的 `extractDomainInterfaceSteps`，以及 `overviewSections.ts` 的 `formatOverviewMarkdown` 没有消费者。其他列出的导出有内部、测试或 UI 镜像消费者。影响：可作为后续完整使用者审计线索；当前不作退役结论。

#### 文档、实现、类型、测试与边界核对

- Markdown 阅读面与 Controlled Flow 语义围栏分开；`projectDesignReading()`、Phase 投影、Environment overview、testTree 文档状态与 `documentFacts` 隔离行为与锚点描述基本相符。相关证据见 `loadWorkspaceDocs.cjs:174`、`479-570`、`designReading.test.mjs`、`parseDocParts.test.mjs`、`testTree.test.mjs`、`documentPseudoInterfaces.test.mjs`。
- ProjectDocumentModel 类型依据 `loadWorkspaceDocsFromFiles()` 返回值；`documentFacts` 保持阅读模型根部独立，不进入 `environment.parts`。UI 类型/实现副本属于各 Environment 自维护的 Bridge 数据适配，不能据此推导可统一共享源码。
- ProjectDocuments 不导入 FileRules 或 Compiler；共享使用 `shared/compilationFiles.cjs`、`shared/controlledFlowText.cjs` 与 shared-contracts 声明相符。Workspace 通过 `readProject.cjs` 消费。
- 已有测试覆盖投影和 facts 隔离；静态测试文件没有执行。源码行数空断言与别名镜像差异如发现 1、2。
- 跨 Environment 镜像中，Cursor 称 `parseDocParts.ts`、`parseTypeDoc.ts`、`typeRefs.ts`、`domainRefs.ts` 内容一致，唯 overviewSections 漂移。确认的重复副本不是已证实废弃实现。

#### 后续事项

- **待用户决定**：统一 Backend 与 UI 的 overview 标题别名时，以哪一侧语义作为正式行为；审查报告不更改任何一侧。
- 建议在合适的测试归属内修复 lineCount 用例的空断言；当前只记录缺口，不新增/运行测试。
- 收紧 `document-projection.md` 的范围表述，并把无人引用导出项保留为待确认审计清单，不直接删除。

### Backend ENV → ProjectDocuments → `source-assembly.md`

- **文档路径：** `_docs/_Backend-ENV/ProjectDocuments/source-assembly.md`
- **职责与实现范围：** 通过 `readProject()` 将 Project/Bridge/Environment/Domain 事实装配成唯一 Controlled Flow source，并组合文档阅读模型；对应源码、类型、Workspace 消费者及文档装配测试均纳入本次审查。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；三处审查前已有 FileRules 改动原样保留。未运行测试或构建。

#### 发现

1. **低｜伪代码文件归属不准确（已证实）**：`_docs/_Backend-ENV/ProjectDocuments/source-assembly.md:26-27` 把文档模型读取和投影归属给 `readProject.cjs`；实际 `Backend ENV/src/ProjectDocuments/readProject.cjs:7-10` 调用 `loadWorkspaceDocs()` 并合并结果，投影逻辑位于 `Backend ENV/src/ProjectDocuments/loadWorkspaceDocs.cjs:479-570`。影响：步骤到源码的定位说明不准确。
2. **中｜缺失输入错误分支无直接测试（已证实的静态覆盖缺口）**：设计 `source-assembly.md:19` 要求缺 Environment/Bridge 文件或缺 controlled-flow 围栏立即报错；实现分支位于 `Backend ENV/src/ProjectDocuments/loadProjectSource.cjs:246-267`。静态查看已有文档测试未发现直接触发这些装配错误分支的断言；测试未运行。影响：实现存在相应错误路径，但其回归保护不明确。
3. **低｜固定拼接顺序和声明壳剔除缺少专项测试（覆盖观察）**：实现 `loadProjectSource.cjs:271-274` 按 Bridge、Environment、Project stage 拼接；`source-assembly.md:15,18` 规定壳只用于定位且顺序固定。现有流程测试可能隐式使用装配结果，但没有找到专门锁定这两条规则的测试。
4. **低｜`envDirForFile` 存在已证实的域内重复实现**：`Backend ENV/src/ProjectDocuments/loadProjectSource.cjs:30-36` 与 `loadWorkspaceDocs.cjs:78-84` 为逐字相同的 helper。属同一 Domain 内重复，不构成跨域违规；不据此推断可删除。
5. **疑点｜Controlled Flow 围栏正则的空白处理不同**：`loadWorkspaceDocs.cjs:12` 的 `FLOW_FENCE_RE` 与共享 `extractFlow()` 的识别方式对围栏标记后的行尾空格可能有不同处理；当前没有证据显示现有项目触发差异，暂不定性为缺陷。

#### 文档、实现、类型、测试与边界核对

- `readProject.cjs:7-10` 组合 `loadProjectSource()` 和 `loadWorkspaceDocs()`；`loadProjectSource.cjs:240-274` 负责唯一 source 的桥接、声明和实现体装配。只给已经声明的 Interface 填实现体，未发现凭 Domain 文件增添公开 Interface 的行为。
- `_docs/_Backend-ENV/types.md` 的 `ProjectDocumentModel` / `documentFacts` 描述与 `loadWorkspaceDocs.cjs:489-570` 返回结构相符；内部 facts 与 UI 投影的分离由 `documentPseudoInterfaces.test.mjs` 的静态测试内容覆盖。
- 现有测试线索包括 `parseDocParts.test.mjs`、`documentPseudoInterfaces.test.mjs`、`compilationContext.test.mjs`、`validateWorkspaceDocs.test.mjs` 和 `domain-dependency-graph.test.mjs`。覆盖具体边界见发现 2、3；本次未运行测试。
- ProjectDocuments 的正式跨域读取入口为 `readProject.cjs`，由 Workspace 调用；`shared/controlledFlowText.cjs` 被 ProjectDocuments 与 Compiler 共用，符合 shared-contracts 的声明。没有在本单元发现跨 Domain 私有实现调用。
- 发现 4 是已证实重复；没有证据证明重复/疑似废弃实现可安全删除。未提交的 `validateWorkspaceDocs.test.mjs` 新增用例验证 FileRules 消费 `documentFacts`，断言主体属于 FileRules 契约，不计作本设计的改动或问题。

#### 后续事项

- 建议将 `source-assembly.md:26` 的投影实现归属标为 `loadWorkspaceDocs.cjs`；本审查不修改文档。
- 将缺失文件/围栏错误路径的直接测试列为可能的后续改进，不在本审查中补测。
- `envDirForFile` 重复项仅记录为域内维护线索；正则差异保持疑点，必要时在相关审查中以明确输入行为核验。

### Backend ENV → Workspace → `project-workflows.md`

- **文档路径：** `_docs/_Backend-ENV/Workspace/project-workflows.md`
- **职责与实现范围：** Workspace 编排列表、项目读取、流程投影和校验；实现闭环含其认领的 9 个实现文件、Backend Environment 类型、Gateway 直接调用点及相关测试。
- **结论：** 存在一般改进项（无阻塞）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；相关三处未提交 FileRules 改动按当前工作区另行识别，未归入 Workspace 设计缺陷。未运行测试或构建。

#### 发现

1. **中｜文档与实现次序不一致（已证实）**：`_docs/_Backend-ENV/Workspace/project-workflows.md:7,15-20,28-33` 描述固定的 FileRules 与 Compiler 调用顺序；实际 `Backend ENV/src/Workspace/compileProject.ts:51-65` 先 `readProject()`、再 `compileFlow()`，随后经 `prepareWorkspaceModel()` 与 `validateWorkspaceDocs()` 执行 FileRules 检查。独立校验路径 `Backend ENV/src/Workspace/validateWorkspaceDocs.cjs:14-25` 也先编译再检查文档。影响：伪代码对调用次序的契约描述已失真；当前证据未显示输出行为因此不同。
2. **低｜实现文件归属映射不准确（已证实）**：设计伪代码 `project-workflows.md:16,19` 将路径校验映射到 `projects.ts`、将 `loadProject()` 的 `validateDocumentRules()` 映射到 `compileProject.ts`；实际路径校验在 `Backend ENV/src/Workspace/projectPath.ts`，而规则调用经 `Backend ENV/src/Workspace/validateWorkspaceDocs.cjs`。实现认领文件清单完整，问题在步骤对应文件说明。
3. **疑点｜共享快照契约措辞需由 Compiler 设计确认**：`_docs/_Backend-ENV/shared-contracts.md:16` 限定 Compiler 仅在文档说明会读项目文件时才使用文件快照；`Backend ENV/src/Workspace/prepareWorkspaceModel.cjs:6,25` 在 Workspace 快照作用域内调用 `projectInterfaceReadModel()`。源码定位到 `Backend ENV/src/Compiler/compileFlow.cjs:43-67`；当前 Workspace 证据没有证明该函数实际读取文件，因此不能据此认定发生边界违规。需在审查 `Compiler/compiler-entry.md` 或相关 Compiler 设计时核实。
4. **疑点｜ViewState 类型命名**：`Backend ENV/src/Workspace/projectRequest.ts:2` 导入 `ViewState`，类型汇总中的相关名称为 `ProjectionViewState`（Cursor 报告定位 `_docs/_Backend-ENV/types.md:505-515`）。Wire 契约以 OpenAPI 为准，现有证据不足以判定内部类型名称不一致构成契约问题。
5. **低｜失败路径测试覆盖疑点**：Cursor 在静态查看 `Backend ENV/test/lib/_docs/compilationContext.test.mjs` 与 `validateWorkspaceDocs.test.mjs` 后，未找到针对 `projectRequest()` 输入形状 400/422 分支及 `loadProject()` 非法项目名/缺失 `_docs/__Project.md` 的直接测试。此为覆盖观察，未运行测试，也未对全仓测试穷尽性作断言。

#### 文档、实现、类型、测试与边界核对

- 四个 Workspace Interface 均有实现；项目数据与调用顺序见 `compileProject.ts:21-89`、`validateWorkspaceDocs.cjs:9-48`、`projectRequest.ts:11-63`。
- 公开类型核对覆盖 `_docs/_Backend-ENV/types.md` 的 `ProjectCatalog`、`ProjectSnapshot`、`ValidationOutcome`、`FlowProjection` 与请求类型；Cursor 报告称其与实现字段及响应结构相符。
- Gateway 直接调用 Workspace；Workspace 调用 FileRules 的公开 `public.cjs`，ProjectDocuments 的 `readProject.cjs` 和 Compiler 声明入口。Cursor 报告引用 `test/lib/architecture/domain-dependency-graph.test.mjs:70-88` 作为现有边界检查证据。没有运行该测试。
- 已有校验、快照和源码归属测试范围见 `Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs` 与 `test/lib/_docs/compilationContext.test.mjs`；未运行。
- 工作区差异关联核对：未提交 `documentation-contract.md` 明确约定 Workspace 传入完整 ProjectDocumentModel（含 `documentFacts`）；HEAD 中 Workspace 已传入完整 `workspace` 与 ownership。未提交的 FileRules 实现及测试对应 FileRules 责任，没有证据显示与 Workspace 当前实现冲突。三处差异均保持未修改。

#### 后续事项

- 修正 Workspace 伪代码步骤顺序与实现文件映射，列为一般改进建议；本审查不直接改文档。
- 在 Compiler 相关内部设计审查中确认 `projectInterfaceReadModel()` 是否读取项目文件，再决定 shared-contracts 疑点的结论。
- 失败路径是否需要直接测试是覆盖建议，作为后续审查/计划候选记录，不在本审查中新增或运行测试。
- 尚无需用户决定的已证实重大边界或行为问题。

### Backend ENV → Compiler → `call-structure.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/call-structure.md`
- **职责与实现范围：** 从解析后的 FlowIR 建立调用实例、步骤来源、作用域和 await 续体；核对 Compiler 解析/投影入口、CallStructure 类型、序列投影、批注 stepId 消费及相关已有测试。
- **结论：** 存在一般改进项（无已证实阻塞问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计相关源码与测试没有审查前差异。三处原有 FileRules 差异与本条无关且保持原样。未运行测试或构建。

#### 发现

1. **中｜CallNode“稳定身份”未声明重复兄弟边界（已证实）**：`Backend ENV/src/Compiler/flow/internal/callStructure.cjs:84-100` 以父作用域、节点内容和 occurrence 生成 ID。内容互异的兄弟增加/调整不会影响既有 ID；相同内容兄弟依赖遍历顺序，在其前插入或重排相同内容节点会改变后续 occurrence 及 ID。`_docs/_Backend-ENV/types.md:384-402` 将 `CallNode.id` 直接描述为“稳定身份”，未写此边界。当前影响限于同一运行会话内引用节点的 `stepId` 可能漂移：`interfaceOps()` 将节点 ID 作为步骤 ID（`callStructure.cjs:343-358`），DesignReview 按当前投影校验该 ID（`targetValidation.ts:62-67`），而 AnnotationSet 当前由进程内 Map 保存（`store.ts:36-38,115-137`）；没有证据表明批注会跨重启持久化。影响：类型措辞比实现可保证范围更宽，但暂未证明产生跨重启数据损坏。
2. **低｜递归循环边界缺少直接测试（静态核对确认缺口）**：实现以 `stack.has(key)` 阻断递归并追加循环调用错误（`callStructure.cjs:104-110`）；检查 `callStructure.test.mjs`、`sequenceOps.test.mjs` 和 `internal/executionTree.test.mjs` 未找到循环/递归负例。其他调用实例与 await 续体有测试，但未覆盖该错误分支。
3. **疑点｜`branchArm.localId` 当前没有 Parser 赋值来源**：CallStructure 用 arm label 与 localId 生成分支臂身份（`callStructure.cjs:296-313`），但在 Compiler 源码范围搜索未找到 Parser 写入 localId。若多个同名 arm 可出现在同一分支，身份会落到 occurrence 区分；现有资料不足以确认语言是否允许该情形或是否有契约后果，故不作为已证实缺陷。
4. **疑点｜`interfaceBodySteps()` 的无 CallStructure 回退可能是兼容路径**：实现标注正常管线不应发生（`callStructure.cjs:361-405`）；当前相关测试走带 CallStructure 的完整 IR，未证明该分支可删除。另 `graph: ""` 清理候选在 `flow-projection.md` 中已有记录，但位于其他实现单元，本条不重复归属或宣告废弃。

#### 文档、实现、类型、测试与边界核对

- Parser 在结束时构建 `ir.callStructure` 并合并其错误（`parse.cjs:1070-1078`）；Compiler 投影入口可在没有预建结构时重建（`emit.cjs:53-66`）；Workspace 只在项目模型上附加结构（`loadWorkspaceDocs.cjs:487,570`）。所查调用均在 Compiler/Workspace 公共入口内，未发现跨 Domain 导入私有实现。
- CallStructure 调用实例 ID 与序列行 `msg-N`/`note-N`/`switch-N` 编号区分清楚；后者属于投影顺序身份（`sequenceModel.cjs:51-55,83-88,145-150`）。文档的序列端点契约明确声明顺序 ID 不跨文档修改稳定（`flow-projection.md:113-116`）。
- 现有测试静态断言覆盖：同一 Interface 两次调用有独立 callSite、插入内容不同步骤保持既有身份、重复步骤 ID 唯一（`callStructure.test.mjs:67-107`、`internal/executionTree.test.mjs:77-86`）；await 子调用展平和续体顺序（`sequenceOps.test.mjs:35-57`、`emit-await.test.mjs:139-164`）。它们没有测试同内容兄弟插入后的身份，也没有直接覆盖递归错误分支。所有测试均未运行。
- 未发现可证实应删除的重复或废弃实现；无结构时回退分支作为疑点保留。

#### 后续事项

- **待用户决定**：`CallNode.id` 的正式契约是否限定为“内容不同节点在同一父作用域内保持稳定”，并将重复内容兄弟的 occurrence 边界写进类型/设计说明。
- 可为递归循环错误分支增加直接负例；本轮不增改或运行测试。
- 在未确认调用兼容义务前，不移除 `interfaceBodySteps()` 回退分支。

### Backend ENV → Compiler → `compile-pipeline.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/compile-pipeline.md`
- **职责与实现范围：** 描述 Workspace 提供 controlled-flow source 后，Compiler 解析、名称解析、严格校验、CallStructure 与逻辑投影的顺序和请求内复用契约；闭环含 Compiler 门面、Parser、投影入口、Workspace 直接消费者及已有相关测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本单元相关源码与测试无审查前差异。既有三处 FileRules 工作区改动与本单元无关并原样保留。未运行测试或构建。

#### 发现

1. **中｜伪代码阶段归属不准确（已证实）**：`compile-pipeline.md:32-36` 把引用解析和 CallStructure 构建均标为 `compileFlow.cjs` 步骤；实际 `compileFlow.cjs:14-16` 调用 `parseFlow()`，Parser 在 `parse.cjs:1070-1078` 构建 CallStructure 并运行 `resolvePlan()`。`compileFlow.cjs:9-10,42-64` 对 CallStructure 的直接消费属于 Interface 阅读模型，不是管线中的解析步骤。影响：实现阶段与其设计认领单元的归属映射误导读者。
2. **中｜伪代码阶段顺序颠倒（已证实）**：`compile-pipeline.md:11-16` 先写结构展开副本、后写 CallStructure；实际 `compileFlow.cjs:14-25` 先完成 `parseFlow()`（其内部已建立 CallStructure/解析诊断），再克隆 blocks 并展开声明事件副本，之后才执行 plan/judge 校验。影响：读者会错误理解 CallStructure 的输入及后续 judge 使用的模型。
3. **中｜“组合编译结果同一诊断只出现一次”有一个兼容入口例外（已证实，范围受限）**：`compile-pipeline.md:18` 作唯一一次承诺。Parser 的 `indexPortIns()` 对重复 PortIn 加 warning（`parse.cjs:987-1007`），投影侧 `emitWalk.buildPortInIndex()` 对同一重复项也加 warning（`emitWalk.cjs:7-21`）。测试兼容入口 `flow/internal/index.cjs:18-40` 会拼接两边 warnings，因此此类输入可能重复报告；现有 `parse.test.mjs:126-142` 只验证 Event 域缺失警告的一次性。该证据只覆盖兼容 compileFlow 路径；正式 Compiler 门面 `compileFlow.cjs` 的 `validateFlowProjection()` 不把 projection warnings 纳入返回值（`compileFlow.cjs:35-40`），不能泛化为所有正式入口重复告警。影响：承诺需要明确适用入口，或后续统一告警来源。
4. **中｜失败诊断保留承诺与现有失败载荷不完全闭合（已证实边界差异）**：文档 `compile-pipeline.md:24-26` 要求失败返回诊断；Workspace `compileProject.ts:50-59` 在 `readProject()` 抛错时返回单条错误消息、空 source 和 `ir: null`，没有部分装配诊断。Compiler 的 `compileFlow.cjs:36-40` 返回投影 errors 与 projection，不包含 projection warnings；解析器 `parse.cjs:1071-1078` 将 resolve 错误加入 warnings。影响：不同失败阶段可保留的信息和诊断分类不一；是否要求装配失败保留部分 source/IR、是否应将某类 resolve 错误归为 error，属于行为/契约待决项，不据此自行要求改实现。
5. **低｜请求内复用契约需说明适用入口（部分已兑现）**：`compile-pipeline.md:68-70` 以一次源装配/解析描述主路径与独立校验入口。`shared/compilationFiles.cjs` 作用域有相应缓存测试；Workspace 主路径由 `compileProject.ts:62-65` 传递已有 compiledFlow/workspace 给校验，独立 `validateWorkspaceDocs()` 则在无 compiled 输入时自行读取并编译（`validateWorkspaceDocs.cjs:9-24`）。因此“各一次”适用于完整入口链路，不应解读为 Compiler `compileFlow()` 自己装配文件；当前设计已有此边界概述，建议更精确地标注入口。
6. **疑点｜兼容层与当前门面并存**：`flow/internal/index.cjs:18-40` 提供测试兼容的旧 compileFlow 组合路径，当前测试仍调用它；它与 `Compiler/compileFlow.cjs` 门面的职责/诊断组合不同。不能据名称相同或测试引用判定其可删除。另 `emitGraph` 被 `flow-projection.md` 标记为清理候选且仍有测试消费者；归属不在本单元，本条仅交叉引用。

#### 文档、实现、类型、测试与边界核对

- 当前 Compiler 主门面只接收 source 并调用 Parser；ProjectDocuments/Workspace 负责读取与装配；Workspace 用 `validateFlowProjection()` 接收既有 IR。所查生产调用遵循这一边界。
- `emitFromIr()` 从 IR 克隆带运行标记的 blocks 并构建独立 PortIn 索引（`emit.cjs:43-74`）；分组作为只读投影输入并在输出边界复制，与文档 `compile-pipeline.md:20-22,66` 描述一致。
- 已有静态测试覆盖请求内文件复用、单次解析/磁盘读取、解析警告单次（仅一个事件警告分支）、投影/Stage 控制脊和生命周期场景；相关文件包括 `Backend ENV/test/lib/_docs/compilationContext.test.mjs`、`Backend ENV/test/lib/flow/parse.test.mjs:126-142`、`Backend ENV/test/lib/flow/internal/validateControlSpine.test.mjs`、`Backend ENV/test/lib/flow/workspaceLifecycle.test.mjs`。缺少重复 PortIn 告警、失败诊断保留及 `projectInterfaceReadModel()` 重复同类步骤分配的直接覆盖。未运行测试。
- 相邻设计 `syntax-resolution.md`、`call-structure.md`、`flow-projection.md` 分别认领解析/调用结构/投影实现；本条不把它们的归属差异重复判为本设计实现错误。未发现可确认删除的重复或废弃代码。

#### 后续事项

- **待用户决定**：重复 PortIn 告警应归一到解析阶段，还是将“一次”承诺限定到解析警告不被正式投影重报；前者涉及行为，后者涉及契约措辞。当前重复证据限于测试兼容入口。
- **待用户决定**：编译/装配失败是否必须保留部分 source/IR 及分类诊断，及哪些解析错误应作为 errors 而非 warnings 暴露。
- 修正伪代码阶段映射/顺序并补齐针对性失败与重复告警覆盖可作为后续建议；本轮不修改或运行测试。

### Backend ENV → Compiler → `compiler-entry.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/compiler-entry.md`
- **职责与实现范围：** 描述 `flow.cjs` 兼容出口、CommonJS/全局 Flow 包装与内部索引转交；核对 UMD 包装、导出清单、TypeScript 桥接、Workspace 正式入口、仓内兼容消费者与测试保护。
- **结论：** 存在一般改进项；另有全局出口兼容义务待决。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计实现没有审查前差异。`validateWorkspaceDocs.test.mjs` 属于审查前已修改文件，其 flow.cjs 归属用例仅按当前工作区观察，不视为 HEAD 已有保护。未运行测试或构建。

#### 发现

1. **低｜设计未说明导出面宽度与 TS 桥接负载（已证实）**：`compiler-entry.md:5-9` 仅说转交内部模块索引。实际 `flow/internal/index.cjs:42-68` 再导出 resolve、CallStructure、judge、sequenceOps、sequenceModel、collapse、shared helper 及测试兼容 `compileFlow`；`flow/parse.ts:4-14`、`flow/emit.ts:3-12` 在 TS wrapper 的运行时路径中 require `flow.cjs`。影响：设计将其概括为兼容出口，未呈现完整内部导出面及生产桥接依赖，读者可能误判它仅供旧测试使用。
2. **中｜UMD 全局分支没有仓内消费者或专门测试（已证实的覆盖事实，兼容性待决）**：`flow.cjs:1-7` 有 CommonJS 与 `root.Flow` 分支；仓内静态搜索只发现 CommonJS `require()` 消费，没有 `globalThis.Flow`/`window.Flow`/`global.Flow` 消费或 UMD 全局断言。重构路线 `phase-1-capability-inventory.md:60` 也要求核查仓外使用者。影响：无法仅凭仓内证据确认全局分支的兼容承诺；不据此判定可删。
3. **疑点｜直接浏览器脚本执行的环境要求未说明**：UMD 外壳在 `flow.cjs:2-6` 无论 module 分支如何都会调用 factory，而 factory 内使用 CommonJS `require()` 加载 internal/index。未发现仓内全局消费者或已运行的浏览器加载验证；如果契约承诺此文件可作为未打包脚本直接在浏览器加载，当前代码需要额外的 require 提供者。若只作为构建器可处理的 CommonJS 源模块，则该观察不构成缺陷。需确认全局出口的实际加载方式。
4. **信息｜正式 Workspace 门面与 flow.cjs 兼容入口已区分**：Workspace 生产侧经 `Compiler/compileFlow.cjs`（`compileProject.ts:10,62`、`validateWorkspaceDocs.cjs:7`、`prepareWorkspaceModel.cjs:6`）；flow.cjs 由 TS wrapper 和若干测试使用。Compiler 主文档列出 `compileFlow.cjs` 与 `flow/project.ts` 为跨 Domain 入口（`Compiler.md:51`），未将 flow.cjs 列为该契约，现有边界可解释。

#### 文档、实现、类型、测试与边界核对

- UMD wrapper 本身仅选择 CommonJS 导出或设置 `root.Flow`，再调用 internal/index；没有本地解析/校验/投影算法，与设计职责描述一致。
- 测试经 CommonJS 消费多个 flow.cjs 导出，属于导出面变化的间接保护；未发现专门验证 UMD 全局分支或完整导出形状的测试。测试未运行。
- 三处既有未提交 FileRules 改动与本设计实现无关；其中归属 flow.cjs 的文档契约测试位于已修改的 `validateWorkspaceDocs.test.mjs`，该保护只代表工作区状态。
- 没有证据足以宣布宽导出或全局分支可删除；导出到底是稳定兼容 API、仅桥接适配器还是弃用候选仍需外部消费者信息。

#### 后续事项

- **待用户决定/核实**：`root.Flow` 分支和完整 CJS 导出面对仓外的承诺是什么；先核实仓外调用者，再决定保留、收窄或弃用。
- 明确全局分支的加载环境（浏览器直接脚本、打包器或其他注入 CommonJS require 的运行环境）。
- 可在设计文档中登记 TS wrapper 依赖与实际导出类别；审查不修改正式设计。

### Backend ENV → Compiler → `flow-projection.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/flow-projection.md`
- **职责与实现范围：** Compiler 逻辑投影契约，覆盖 SequenceModel、stay/await、执行树、StageScope/handlerGroups、StageMap、折叠、分段、身份以及 UI 几何边界；核对该设计认领的投影模块、类型和 UI 消费者/已有测试。
- **结论：** 存在一般改进项（当前未发现阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计认领源码无审查前差异；三处 FileRules 工作区差异与本条无关。未运行测试或构建。

#### 发现

1. **中｜空 `graph` 字段清理写成已完成但实现仍返回字段（已证实）**：`flow-projection.md:226-228` 说删除 emit 结果、FlowViewModel 和项目投影返回中的 `graph`。实际 `Backend ENV/src/Compiler/flow/internal/collapse.cjs:88-97,149-158` 两个折叠分支仍返回 `graph: ""`，`flow/internal/index.cjs:18-28` 无流程兼容结果也返回空字符串；FlowViewModel 类型未声明该字段。仓内静态搜索未发现生产/UI 消费，唯一测试引用 `Backend ENV/test/lib/flow/parse.test.mjs:13-21` 以 `assert.ok(!a.graph)` 断言 falsy，空字符串仍满足。影响：文档宣称与实际返回对象形状不一致，但没有证据表明当前运行行为被消费者依赖。

#### 文档、实现、类型、测试与边界核对

- 对认领投影实现的静态抽查与 Cursor 对照显示：行身份/语义角色在结构化节点创建时提供；stayEdges/awaitSpans 依据投影行及其身份；折叠后消息端点同步调整；执行树沿 CallStructure 作用域生成顺序；StageScope 与 handlerGroups 区分独立事件；StageMap 使用显式输入/输出契约；Interface segmentation 共用 `projectNoteSegments()`；查询索引限定单次发射。对应证据包括 `sequenceModel.cjs`、`deriveStayEdges.cjs`、`collapse.cjs`、`executionTree.cjs`、`stageTopology.cjs`、`projectNoteSegments.cjs`、`emitRuntime.cjs` 与 `prepareWorkspaceModel.cjs`。
- UI Diagram 消费逻辑身份及关系再映射几何；未见其从场景坐标推断调用归属或顺序的证据。设计边界未发现与相邻 Compiler 文档的已证实冲突。
- 已静态查看的测试包含具体端点、执行顺序/分支类别、折叠、独立事件各发射自身请求及 stay/message 共用 pathId 的断言。测试均未运行。
- 对 deferredWires、`tag.out`、空 substages/activeSubstages/substageLabels 的退役陈述按引用/消费者检索核对；未将未发现消费者本身当成可删除结论。唯一确认的文档/实现差异为 `graph: ""`。

#### 后续事项

- **待用户决定**：按“字段已删除”契约移除剩余空占位，还是保留内部兼容形状并调整设计文字。当前无仓内生产消费者证据；测试断言也未验证属性不存在。
- 本轮只记录差异，不修改返回结构、正式设计或测试。

### Backend ENV → Compiler → `semantic-validation.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/semantic-validation.md`
- **职责与实现范围：** 定义 FlowIR 硬性语义检查、Stage 投影非空检查、诊断原则、连续 Interface 调用点归属、Compiler 与 FileRules/Workspace 分工及已编译 IR 复用；闭环含 validatePlan/judge/validateStageProjections、Workspace/MCP 直接调用和已有测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计及认领源码无审查前差异；三处 FileRules 改动与本设计无关并原样保留。未运行测试或构建。

#### 发现

1. **中｜解析诊断可能同时出现在错误和警告通道（已证实）**：`validatePlan.cjs:231-240` 将 `ir.warnings` 加入阻断 errors；Compiler 门面随后又原样返回 `warnings`（`compileFlow.cjs:25-32`）。Workspace 将编译 errors/warnings 分别带入校验与项目结果（`validateWorkspaceDocs.cjs:32-39`、`compileProject.ts:66-72`），MCP 再将两组拼成 diagnostics（`mcpValidateTool.ts:32-35`）。影响：同一个解析问题的底层诊断可能既作为阻断错误又作为警告展示；具体格式可能分别带 `controlled-flow:` 前缀，仍会造成重复呈现和等级不一致。未运行 API 或工具验证，仅据静态数据流确认。
2. **低｜解析诊断严格提升规则未在本篇说明（已证实的文档缺口）**：`semantic-validation.md:20` 说明 error/warning 的原则；实现注释 `validatePlan.cjs:238-240` 明确严格模式把解析、缩进、I/O 和名称解析诊断都纳入阻断错误。影响：读者无法从本篇判断解析 warning 在完整校验中会被提升为 error；该缺口与发现 1 相关，但作为文档契约分别记录。
3. **低｜`validateStageProjections()` 对无投影函数静默返回通过（已证实实现，当前生产路径无异常证据）**：`validateStageProjections.cjs:4-5` 在 `projectIr` 不是函数或 IR 无流程时直接返回空错误；当前门面唯一生产调用传入 `emitFromIr`（`compileFlow.cjs:36-39`），故未证实当前请求绕过检查。影响：未来误用空函数时声明 Stage 非空约束会被静默跳过。
4. **低｜judge 规则缺少具名直接单元测试（静态覆盖观察）**：`judgeExternals`、`judgeSelfCalls`、`judgeAwaitVariableClash` 被 `compileFlow.cjs:28-30` 调用；在现有 Backend 测试中未找到针对这三个函数的直接断言，主要通过组合入口间接覆盖。影响：变量时间轴/外部调用规则的失败路径较难从测试直接定位；不据此断言行为失效。

#### 文档、实现、类型、测试与边界核对

- Stage 非空检查只遍历声明 Stage，并按 sequenceModel 是否有行判错（`validateStageProjections.cjs:4-22`）；任意 Stage 名的测试验证不依赖产品专名。回程匹配由声明契约决定，不自动补箭头。
- 连续 Interface 检查保留调用者身份并避免把共享目标分别判为独占（`validatePlan.cjs:152-165,214-217`）；测试 `validatePlan.test.mjs:236-257` 覆盖多个调用者共享目标。
- 文档目录/Type/source ownership 由 FileRules 与 ProjectDocuments 处理；Compiler 仅消费已装配 source/IR。Workspace 的完整校验入口供 HTTP/MCP 共用，Stage 校验复用传入的 IR。未发现职责边界冲突。
- 相关已有测试静态覆盖了 Stage 投影空/非空、连续性、返回契约与工作区生命周期；均未运行。

#### 后续事项

- **待用户决定**：解析诊断提升为 error 后是否应从 warnings 通道去重，或接受两通道展示并明确文档说明；前者会改变 UI/MCP 诊断输出。
- 明确哪些解析诊断应保留 warning 等级、哪些属于严格阻断错误，并说明转换规则。
- 可为 judge 三类规则增加直接负例以及为无投影函数配置增加防御性检查；本轮不修改或运行测试。

### Backend ENV → Compiler → `syntax-resolution.md`

- **文档路径：** `_docs/_Backend-ENV/Compiler/syntax-resolution.md`
- **职责与实现范围：** 负责 controlled-flow 声明/步骤解析及调用、Event、Bridge 引用解析，认领 `parse.cjs`、`resolve.cjs`、`shared.cjs`；核对语言规则来源、直接调用、类型/测试和跨 Domain 解析行为。
- **结论：** 存在一般改进项（无已证实阻塞问题；两项语言行为待决）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计认领实现均无审查前差异，原有 FileRules 改动未触及本条。未运行测试或构建。

#### 发现

1. **中｜旧 phase/pretest/ai/human 行仍被静默剥离，与语言规则相反（已证实）**：`parse.cjs:164-170` 命中这些行后直接 `continue`，不产生诊断；唯一语言规则 `controlled-flow.md:40` 明确写“不再由 Compiler 静默剥离”。影响：输入中的旧包装/角色行可能被忽略，Parser 实际行为与规则文档矛盾。`parse.test.mjs` 未找到锁定这条行为的断言。
2. **疑点｜cross/Bridge 引用失败被一概豁免，严格拒绝规则的边界需确认**：`resolveCrossCall()` 在无目标 Environment/port face/bind 时返回 null（`resolve.cjs:54-112`）；调用者 `collectResolveErrors()` 注释 outbound-only cross 无接纳绑定不算错误，并不为该失败加入诊断（`:165-180`）。直接 call 的 unresolved 路径会加入“未解析调用”错误（`:141-152`）。`controlled-flow.md:64` 又写未声明或歧义 Environment/Domain/Interface/Bridge/Event/Type 必须拒绝。影响：某些 cross 输入无法区分有意 outbound-only 与目标本应存在但解析失败；是否属于强制拒绝的范围需明确。
3. **低｜handlerGroups 的 displayFrame 由消费者默认推导而非 Parser 明确声明（已证实）**：本篇 `syntax-resolution.md:7` 说分组来源明确决定 displayFrame。Event 目录显式 `false`（`shared.cjs:1045-1053`），alt 分组显式 `true`（`parse.cjs:964-971`），但 `collectStageHandlerGroups()` 不写该字段（`shared.cjs:1059-1077`）；运行时与 UI 都把非 false 作为 true（`emitRuntime.cjs:1324-1331`、`tabs.ts:20-28`）。影响：handlerGroups 的默认框行为实际由消费者约定，和文档概括不完全一致。

#### 文档、实现、类型、测试与边界核对

- Type 文件存在性闭合归 ProjectDocuments/FileRules；Compiler 对 Type 的类型键规范化不等于文档文件校验，职责划分与 `semantic-validation.md` 相符，不重复记为本篇问题。
- 解析测试静态覆盖稳定 IR、ENV 上下文结束、退役 module/link/request/tag.out 行为、部分解析警告及 Event 声明缩进体拒绝。对上述 phase/pretest/ai/human 剥离及 cross 解析失败无直接测试；未运行测试。
- 测试中 `validatePlan.test.mjs` 的返回/孤立 Interface/分支等属于相邻 semantic-validation 单元，不将其误报为 Parser 实现测试缺失。
- 未发现可确认删除的重复或废弃实现。

#### 后续事项

- **待用户决定**：退役包装/角色行应改为诊断拒绝，还是将语言文档恢复为允许静默剥离；本轮不改 Parser 或规则文档。
- **待用户决定**：cross 找不到接纳绑定是否一律作为 outbound-only 通知豁免，还是当显式目标/已有连接声明指向缺失引用时必须报错。
- 明确 handlerGroups 是否在 IR 中显式写 displayFrame，或将消费者默认行为写入契约。

### Backend ENV → DesignReview → `annotation-session.md`

- **文档路径：** `_docs/_Backend-ENV/DesignReview/annotation-session.md`
- **职责与实现范围：** 管理 AnnotationSet 生命周期、目标校验、原子替换、读取和方案选择；闭环含 DesignReview store/route/target validator、MCP/App Bridge 直接调用和已有测试。
- **结论：** 存在一般改进项（无阻塞性问题）；目标闭合校验归属有待明确。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计认领实现无审查前差异。原有 FileRules 差异与本单元无关。未运行测试或构建。

#### 发现

1. **低｜缺省值列举不完整（已证实）**：`annotation-session.md:12` 列 id/title/severity/placement；Store 还会将 kind 缺省为 debug，并将 solution id/title 缺省为 `solution-N` / `方案 N`（`store.ts:71-90`）。OpenAPI 已描述这些规则。影响：本设计步骤无法完整预测归一化 AnnotationView。
2. **低｜失败边界未列出 solution 级拒绝条件（已证实）**：`annotation-session.md:20` 未提及同一 annotation 内 solution id 重复，以及 description annotation 不得包含 solutions；实现见 `store.ts:82-93`，静态测试见 `store.test.mjs:67-70`。影响：失败契约列举不完整。
3. **疑点｜ProjectSnapshot 目标闭合校验只由 MCP 编排路径保证**：`annotation-session.md:11,20` 将当前快照目标校验写在生命周期/拒绝边界中。MCP `mcpAnnotationTool.ts:67-80` 确实先 `loadProject()`、逐条调用 `validateAnnotationTarget()`，全部通过后才调用 `replaceAnnotationSet()`；但 Store 自身 `normalizeTarget()` 只拒绝无语义字段（`store.ts:41-54`）。因此快照闭合不是每个 Store 写入调用者都自动获得的保证。影响：读者可能把 Workspace/MCP 编排责任误解为 Store 不变量；是否需收窄文案由职责契约决定。

#### 文档、实现、类型、测试与边界核对

- 空 project/集合、重复 annotation id、空 message、无语义目标等验证发生在 `sets.set()` 前，失败时既有项目集合不被替换（`store.ts:61-115`）；MCP 写入确实先进行 ProjectSnapshot 目标闭合校验（`mcpAnnotationTool.ts:67-80`）。
- Store 为进程内 Map；选择操作验证当前 setId、annotation/solution 存在，重复选择同一方案会取消选择，clear 只删除指定 project。现有 store、targetValidation、MCP 清理/选择测试的断言与文档核心生命周期相符，均未运行。
- App Bridge 读取/选择与 MCP 写入/清理的协议映射由 Gateway 负责；本设计声明的内部操作边界与调用链一致。目标身份跨编辑稳定性另见 Compiler 的 `call-structure.md`、`flow-projection.md` 记录，不重复归属。
- 未发现可确认删除的重复或废弃实现；当前进程内状态/重启消失是明示契约。

#### 后续事项

- 补全默认字段及 solution 级拒绝条件的设计说明。
- 明确 ProjectSnapshot 目标闭合是 MCP 写入用例的前置校验，还是要求所有写入入口均强制闭合；本轮不更改归属或协议。

### Backend ENV → Gateway → `annotation-tool.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/annotation-tool.md`
- **职责与实现范围：** MCP `annotate_workspace` 请求 schema 与 `serveAnnotations()` 适配，覆盖目标编译/验证、完整集合替换、响应及错误包装；核对其与 DesignReview、MCP 注册面和现有测试关系。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计实现无审查前差异。原有 FileRules 差异与本设计无关。未运行测试或构建。

#### 发现

1. **低｜伪代码遗漏项目编译/装配步骤（已证实）**：`annotation-tool.md` 伪代码只画语义目标校验、替换和 MCP 输出；真实 `mcpAnnotationTool.ts:68-80` 先调用 Workspace `loadProject()` 取得快照，再逐条 `validateAnnotationTarget()`，验证全部通过才替换。Compiler 快照是语义目标验证输入。影响：单看伪代码无法还原目标闭合的必要前置步骤。
2. **低｜工具外壳无专门测试（静态覆盖观察）**：`Backend ENV/test/annotation/` 没有 mcpAnnotationTool 专用测试；工具 schema 形状、编译/验证/替换调用顺序和 JSON-RPC 错误包装没有直接断言。Store 的原子替换/规范化与 targetValidation 的目标闭合有独立测试。测试未运行。
3. **信息/待选文档粒度｜severity 缺省未在本工具页重复写明**：实现默认为 suggestion，权威类型/API 文档有该值；此处未发现实现不一致，只是本页输入契约枚举没有写缺省。

#### 文档、实现、类型、测试与边界核对

- Schema 的必填 project/annotations、消息与 target 要求、kind/severity/placement 枚举及语义目标字段，与 Store/targetValidation 运行时校验和 OpenAPI 大体一致；没有坐标/DOM 定位字段。
- `serveAnnotations()` 先编译目标项目，再验证全部 target，成功后调用 `replaceAnnotationSet()` 一次替换；Store 在项目集合写入前完成完整校验，错误响应返回 `{ok:false, reason}` 且标 `isError:true`。工具由 MCP route 分发且在工具清单中注册。
- 批注集合与目标闭合语义由 DesignReview 所有；此单元只负责 Agent 输入的协议映射和传输错误包装。没有发现与 Gateway 主设计边界相冲突的实现。

#### 后续事项

- 在伪代码中补出 Workspace.loadProject() 提供目标快照的步骤。
- 可为工具 schema 与 MCP 错误回执补专用测试；本轮不新增/运行测试。
- 是否在本工具页重申 severity 默认值属于文档维护粒度选择；本轮不修改。

### Backend ENV → Gateway → `app-bridge.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/app-bridge.md`
- **职责与实现范围：** 说明 App Bridge HTTP 路由地图及 Gateway/Workspace/DesignReview handler 归属；OpenAPI 为唯一 wire 契约。核对路由注册、handler 调用、MCP/SSE 边界与 OpenAPI/测试证据。
- **结论：** 清晰可维护（有低优先级命名疑点）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计引用文件无审查前差异。三处原有 FileRules 差异与本条无关。未运行测试或构建。

#### 发现与疑点

1. **疑点/低｜Annotation request 模型名称不一致**：`app-bridge.md:20` 称 POST `/api/annotations` 请求为 `AnnotationChoiceRequest`；OpenAPI 使用 `AnnotationSelectionRequest`。`_docs/_Backend-ENV/types.md:138-145` 将 `AnnotationChoiceRequest` 定义为此 App Bridge 请求体类型。由于本页明确以 OpenAPI 为唯一 wire 契约，这更可能是文档模型命名差异，而非字段/协议实现不一致。影响：跨文档溯源略有歧义。
2. **信息｜Workspace 调用实现文件标注**：`app-bridge.md:38` 将 `projectFlow()` 调用标在 `projectRoute.ts`，实际 route 调用 `Workspace/projectRequest.ts`；这是按调用发生点标注，伪代码入口职责仍成立，不构成实现错误。

#### 文档、实现、类型、测试与边界核对

- `Gateway/server.ts:13-19` 注册项目列表、项目读取/投影、SSE 及 DesignReview 批注 GET/POST handler；Workspace 路由委托给 Workspace，批注读取/选择仍由 DesignReview 提供，与路由表相符。MCP 是独立 Agent 协议，HTTP OpenAPI 不包含清空路由。
- `projectRoute.ts` 将 POST 输入交给 `projectRequest.ts`；该处用严格字段白名单拒绝客户端携带 IR、source 或替代步骤，之后调用 Workspace `loadProject()` 并构造 FlowProjection/StageMapProjection。SSE 只通知项目名，UI 按契约重新取快照。
- `Backend ENV/test/contracts/appBridge.contract.test.mjs` 静态包含项目列表/快照、Control Flow 和 StageMap 投影、错误输入/状态映射、批注路由及 SSE 断言。未运行测试。
- 本页以 OpenAPI 为 wire 唯一来源、MCP 不混入 App Bridge 的边界与实现一致；未发现阻塞问题。

#### 后续事项

- 如需统一跨文档命名，可将 `AnnotationChoiceRequest` 与 OpenAPI 的 `AnnotationSelectionRequest` 建立显式别名/对应说明；本轮不改任何文档或协议。

### Backend ENV → Gateway → `clear-annotation-tool.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/clear-annotation-tool.md`
- **职责与实现范围：** MCP `clear_workspace_annotations` 的 schema、按项目清理、幂等回执和错误映射；核对 DesignReview Store 调用、工具注册与现有清理测试。
- **结论：** 清晰可维护（纯空白项目名缺直接测试，非契约不一致）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计和实现无审查前差异；三处 FileRules 差异与本单元无关。未运行测试或构建。

#### 观察与核对

1. **低｜纯空白 project 没有直接测试断言（覆盖缺口）**：实现 `mcpClearAnnotationsTool.ts:22-28` 会 trim 后拒绝空白 project 并回 MCP error；`mcpClearAnnotations.test.mjs` 静态断言覆盖空字符串、没有看到纯空白字符串用例。文档“为空”可以涵盖空白；不构成实现/契约冲突。
2. **信息｜不存在项目返回空集合回执，不执行项目编译**：清理工具只查询 Store 并按项目键删除；文档只要求 project 必填且清理当前集合，没有承诺项目目录存在性。因此该行为符合既定范围，不记为缺陷。

#### 文档、实现、类型、测试与边界核对

- Schema 要求 `project`；实现 trim 后判空，先读取旧集合，再清除该项目键，返回 `cleared/setId/count`，空项目错误标 `isError:true`。有/无集合两种回执与公开类型对齐。
- `mcpRoute.ts` 将请求分发至 `serveClearAnnotations()`，工具列表注册名称相符；Store 的 `clearAnnotationSet()` 只删除指定键。HTTP App Bridge 没有 DELETE 清空路由，工具不通过空 `annotate_workspace` 模拟清除。
- `mcpClearAnnotations.test.mjs` 静态断言 schema、首次清除、重复幂等、错误标志和不影响其他项目。测试未运行。
- 没有发现重复或废弃实现。

#### 后续事项

- 若需锁定纯空白 project 行为，可补专门测试；本轮不增加或运行测试。

### Backend ENV → Gateway → `json-rpc-surface.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/json-rpc-surface.md`
- **职责与实现范围：** MCP HTTP/JSON-RPC 外壳，含 GET/POST、初始化、工具列表/分发、批量与 SSE 响应；核对 `mcpRoute.ts`、工具注册、公开错误及 Gateway 测试。行为是否符合协议另以官方规范交叉检查。
- **结论：** 存在一般改进项；协议符合性有待决问题（无本轮实施）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本单元源码和测试无审查前差异，三处 FileRules 差异无关。未运行测试或构建。

#### 发现

1. **高｜有效 JSON-RPC 请求/通知语义与协议要求不一致（已证实，待决兼容问题）**：实现对所有消息都将缺失 id 归一为 null（`mcpRoute.ts:17-21`）；所以无 id 的 `tools/list`/`tools/call` 会返回 `id:null` 响应，而 JSON-RPC 通知不得收到响应。带 id 的 `ping` 则在 `mcpRoute.ts:81-88` 被静默丢弃。MCP 2024-11-05 Ping 规范要求接收方及时返回带原 id 的空 result。影响：通知与请求相关联行为相反；健康探测会无响应。参考：[MCP 2024-11-05 Ping](https://modelcontextprotocol.io/specification/2024-11-05/basic/utilities/ping)、[JSON-RPC 2.0 §4.1](https://www.jsonrpc.org/specification#notification)。
2. **中｜无效请求对象/批量输入未按 JSON-RPC 错误分类（已证实）**：`mcpRoute.ts` 未校验 `jsonrpc` 与 `method` 结构；批量元素经 `msg || {}` 处理后，字符串/数字/null 被映射为未知 method，而空数组会因无输出返回 HTTP 202（`mcpRoute.ts:101-114`）。JSON-RPC 2.0 要求无效请求返回 `-32600 Invalid Request`，空 batch 也不是合法请求；实现行为会给错误输入错误的诊断。参考：[JSON-RPC 2.0 §4、§6](https://www.jsonrpc.org/specification#request-object)。
3. **中｜传输面测试覆盖稀少（已证实的静态覆盖缺口）**：`Backend ENV/test/gateway/server.test.mjs` 静态覆盖 GET 摘要等；未发现对 POST initialize、notification/ping、工具列表/未知方法、batch、parse error 或 SSE 响应外壳的直接传输层断言。工具级测试不经过 `mcpRoute.ts`。影响：JSON-RPC 外壳行为回归难以在本层定位；测试未运行。
4. **低｜未知工具错误码语义需确认**：未知工具名由 `tools/call` 参数传入，当前返回 `-32601`（`mcpRoute.ts:73-74`）；文档只要求报错、不规定码值。它究竟是未找到方法还是无效工具参数的错误映射需按公开协议约定确认。
5. **低｜协议文档用名不一致及批量语义未展开（已证实）**：规则 1 写需改 `route.ts`，实际文件为 `mcpRoute.ts`；文档只称“可批量”，未说明混合 batch 只响应有 id 项、全通知 batch 无响应、空 batch 当前回 202。影响：维护者难以从文档预测这些边界行为。

#### 文档、实现、类型、测试与边界核对

- GET 摘要和工具清单的四个工具名与 Gateway 主文档/route 分发一致；`initialize` 当前固定协议版本 `2024-11-05`，parse failure 返回 `-32700`/HTTP 400；SSE 根据 Accept 包装同一 JSON 体。此处只说明仓内事实，不代表兼容所有 HTTP transport 约定。
- `notifications/initialized` 无响应符合通知模式；`ping` 带 id 无响应及其他无 id 方法仍回响应则见发现 1。
- 现有 server 测试静态检查仅覆盖 GET 摘要及相关 404；JSON-RPC POST 面缺少专门覆盖。所有测试均未运行。
- 工具业务语义仍归对应 MCP 工具设计；App Bridge/OpenAPI 是不同协议，不计入此单元。

#### 后续事项

- **待用户决定/确认**：是否按 JSON-RPC/MCP 规范修正请求/通知与 ping 行为；这会改变公开协议响应和客户端健康探测，审查阶段不实施。
- **待用户决定**：无效 batch 元素/空数组以及未知工具名的错误分类与 HTTP 状态策略。
- 后续可补充此传输层的协议边界测试，并修正文档文件名/批量语义；本轮不改源码、正式设计或测试。

### Backend ENV → Gateway → `migration-ownership.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/migration-ownership.md`
- **职责与实现范围：** 尽管文件名含 migration-ownership，正文标题与内容是 `server.ts` 独立 HTTP 服务入口；核对监听/关闭生命周期、路由注册、Node 与 Web Request/Response 转换、SSE 取消和服务状态边界。
- **结论：** 存在一般改进项（server.ts 主体声明准确）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；server.ts 与相关 route 无审查前差异，三处 FileRules 修改无关。未运行测试或构建。

#### 发现

1. **中｜文件名与正文现行职责不符（已证实）**：`migration-ownership.md:1-5` 标题为“HTTP 服务入口”，只认领 `Backend ENV/src/Gateway/server.ts`，正文不含迁移所有权内容。`git log --follow` 显示曾有一个更宽的兼容/HTTP 入口认领，后续提交 `23d91cd` 收窄为 server.ts，但文件名未同步。该文档仍是 server.ts 的唯一认领页。影响：检索者会依据文件名预期读取迁移/职责转移记录，无法直接发现服务入口说明。
2. **低｜Server 行为说明信息量偏少（已证实）**：正文提到默认端口、路由挂载和无业务状态，但未提及 `HOST` 默认 `127.0.0.1`、SIGINT/SIGTERM 优雅关闭、无路由/异常的 404/500 JSON 包装，或断连时传播 AbortSignal（`server.ts:21-36,48-70,75-82`；SSE 订阅清理见 `projectUpdatesRoute.ts:15-21`）。现行文档格式并未要求伪代码，但这些是 server.ts 的主要行为线索，缺失会降低独立审查价值。
3. **低｜文档入口不易发现（静态搜索结果）**：Gateway 主文档 `Gateway.md:22` 的协议导航未链接本页，仓内引用主要来自源码归属扫描。影响：读者需从某个认领实现反查该说明。此为可发现性问题，非接口或功能问题。

#### 文档、实现、类型、测试与边界核对

- `server.ts:13-19` 的路由映射与 Gateway route / DesignReview annotation handlers 注册一致；`server.ts:21-36,48-72` 只做 Node HTTP 与 Fetch Request/Response 转换、取消信号和分发，未发现其保存项目/批注业务状态的实现。
- 默认监听地址/端口与服务关闭处理见 `server.ts:75-82`；处理器异常与未命中路径返回 JSON 404/500 见 `:59-70`。SSE 断开时 `projectUpdatesRoute.ts:15-21` 取消订阅并关闭流。
- 当前测试含 `test/gateway/server.test.mjs` 和 `test/contracts/appBridge.contract.test.mjs` 的 server/路由/SSE 静态断言；未运行测试。
- 历史 refactoring BND-04-GW 提议调整批注 handler 归属；该计划不是当前生效的用户决策，不据此判定现行实现越界。

#### 后续事项

- 决定是否将文件名改为与 HTTP 服务入口正文一致，或恢复其迁移主题并补对应内容；两者都涉及正式设计文档组织，本轮不改。
- 可在正文增加启动地址、优雅关闭、错误响应与 SSE 取消说明，并从 Gateway 主文档建立导航；本轮不修改正式设计。

### Backend ENV → Gateway → `read-annotation-selections.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/read-annotation-selections.md`
- **职责与实现范围：** MCP `read_workspace_annotation_selections` 只读获取项目当前 AnnotationSet，并投影批注、solutions 与 Human 当前选择；核对 Gateway 注册/分发、DesignReview Store、跨 Domain 类型及工具测试。
- **结论：** 存在一般改进项（无已证实阻塞问题）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计、实现、状态源和测试无审查前差异。三处原有 FileRules 差异与本单元无关，未触碰。测试仅静态查看，未运行。

#### 发现与疑点

1. **中｜既有测试未覆盖空状态和输入失败路径（已证实的覆盖缺口）**：`Backend ENV/test/annotation/mcpAnnotationSelections.test.mjs:8-39` 覆盖已选/未选、重复选择取消和 description 批注；未见不存在 AnnotationSet、空白/缺失 `project` 或失败 MCP 包装的断言。实现对应分支位于 `Backend ENV/src/Gateway/mcpAnnotationSelectionsTool.ts:13-23`。影响：关键空视图及失败路径缺少测试锚点；测试未运行。
2. **低｜伪代码遗漏 `selectedSolution` 投影字段（已证实）**：设计 `read-annotation-selections.md:13` 仅列 solutions 与 `selectedSolutionId`；正式契约 `_docs/_Backend-ENV/types.md:295-305` 和实现 `mcpAnnotationSelectionsTool.ts:18-20` 还包含完整 `selectedSolution`。影响：伪代码对返回字段的描述不完整。
3. **疑点/低｜选择引用失配组合未定义**：实现 `mcpAnnotationSelectionsTool.ts:19-20` 可在内部状态的 selection ID 找不到对应 solution 时返回非空 `selectedSolutionId` 与空 `selectedSolution`。类型只说明各字段可空及未选时均为空（`_docs/_Backend-ENV/types.md:304-305`），没有规定该不一致组合。当前 Store 的公开写路径验证 solution 存在并在替换集合时将 selections 重置为空（`DesignReview/store.ts:113-115,119-134`），故该状态未被证明可由现行公开流程到达；作为数据契约疑点保留，不判为实现缺陷。
4. **低｜Store 导入路径风格不一致（已证实）**：本实现使用相对导入 `../DesignReview/store.ts`（`mcpAnnotationSelectionsTool.ts:1`），`mcpAnnotationTool.ts:1` 使用 `@backend/DesignReview/store`，而 `mcpClearAnnotationsTool.ts` 也使用相对导入。仅风格差异，没有行为影响证据。

#### 文档、实现、类型、测试与边界核对

- 类型契约明确无集合仍成功返回空集合视图（`types.md:281-293`）。实现 trim 后拒绝空 `project`，返回 `ok:false` 且 `isError:true`；有集合时投影契约字段，无集合时返回 `setId:null`、空标题和空 annotations（`mcpAnnotationSelectionsTool.ts:13-23`）。
- `AnnotationSelection` 的七个输出字段与实现一致（`types.md:295-305`）；实现有意不暴露 target、severity、placement、createdAt，这些字段不在查询视图类型中。
- `mcpRoute.ts:4,71,90-95,129` 注册 import、工具分发、tools/list 与 GET 摘要；Gateway 主文档及 JSON-RPC 设计中的工具清单也包含该工具。调用关系与传输包装闭合。
- Gateway 对 DesignReview `getAnnotationSet` 的直接导入与相邻批注/清除工具相同；Store 选择写入检查 setId、批注和 solution，并对重复点击做 toggle。未发现跨 Domain 私有实现或宽泛导出违规。已有测试源码只作静态核对，未运行。
- 未确认重复或废弃实现；没有需本轮裁定的行为或公开协议变更。

#### 后续事项

- **待决/契约确认**：是否在公开类型中约定 selection ID 与 `selectedSolution` 必须一致，以及出现内部失配时的投影语义；现行公开 Store 写路径使其不可达，暂不视为阻塞。
- 可在未来测试计划中覆盖空集合/未知项目、缺失或空白 project 与错误包装；本轮不新增或运行测试。
- 可补齐伪代码中的 `selectedSolution` 字段；本轮不修改正式设计。

### Backend ENV → Gateway → `validate-tool.md`

- **文档路径：** `_docs/_Backend-ENV/Gateway/validate-tool.md`
- **职责与实现范围：** MCP `validate_project` 校验 `project` / `iterationId`，委托 Workspace 完成文档与 Flow 检查，汇总 ValidationOutcome 成 ValidationResult，并仅在成功时发布项目更新事件。核对 Gateway/Workspace 边界、通知路由、类型、测试树和现有验证测试。
- **结论：** 存在一般改进项（无已证实阻塞问题；含公开错误/诊断契约待决事项）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计、实现、Workspace 校验代码及相关测试无审查前差异。三处原有 FileRules 差异与本单元无关、未触碰。测试仅静态查看，未运行。

#### 发现与待决事项

1. **高｜测试树将无直接测试的 Gateway 行为标为完成（已证实）**：`_docs/test/_Backend-ENV.md:18-23` 将 Gateway `serveValidate()` 的成功刷新/失败不刷新列为 `[x]`；现有 `Backend ENV/test/gateway/server.test.mjs:19` 只断言 GET 工具名列表。仓内未发现调用 `serveValidate` 或通过 MCP `tools/call` 调用 `validate_project` 的测试；`appBridge.contract.test.mjs:235-253` 直接调用 `publishProjectUpdate()`，只覆盖 SSE 通知下游，不覆盖 validate 触发逻辑。影响：参数错误、结果诊断合并、成功/失败通知条件没有 Gateway 测试锚点，且测试树状态与证据不符。
2. **中｜缺少项目文档时失败回执可能没有诊断**：`compileProject.ts:40-45` 在缺少 `_docs/__Project.md` 时返回 404 且 `errors: []`、原因在 `body.error`；`validateProject()` 取到空 errors（`compileProject.ts:25-31`），Gateway 因 `ok:false` 返回空 `diagnostics`（`mcpValidateTool.ts:32-40`）。影响：Agent 无法从 ValidationResult 区分该失败原因。设计要求合并 errors/warnings，但未保证失败诊断非空；因此记录为契约缺口，不判为文档/实现不一致。
3. **中｜未捕获异常没有 MCP/JSON-RPC 错误映射**：`serveValidate()` 调用校验不捕获异常（`mcpValidateTool.ts:32-36`）；`mcpRoute.ts:103-120` 仅捕获 JSON 解析异常，`handleCall` 异常不转 JSON-RPC 错误。独立 `Gateway/server.ts:65-69` 会兜底为 HTTP 500 的 `{error}` JSON；通过 MCP route 的带 id 调用因此可能丢失 JSON-RPC 关联。影响：异常时客户端处理行为与本设计未定义的错误包装边界不清。
4. **中｜已有 errors/warnings 重复会进入 validate diagnostics（已由前案确认）**：本报告 `Compiler/semantic-validation.md` 发现 1（约第 485 行）记录解析诊断可能同时进入 errors 和 warnings；`mcpValidateTool.ts:35` 直接拼接两组。影响：Gateway 回执可能重复呈现同一底层诊断并呈现不同级别；本条记录其对 MCP 返回面的影响，不重复计作 Compiler 发现。
5. **低｜测试树错误描述 Gateway 的下游职责**：测试树 `:20` 写“委托 Compiler”，而本设计及 Workspace 工作流明确由 Gateway 委托 Workspace，再由 Workspace 编排 Compiler/FileRules。影响：会误导测试归属和责任边界。
6. **低｜三份设计镜像缺少防漂移证据**：本设计在 `_docs/`、`Backend ENV/_docs/`、`UI ENV/_docs/` 内容相同，但未发现保障同步的测试或工具。影响：若镜像需持续维护，单点编辑可能造成文档漂移；是否为刻意约定待确认。
7. **疑点/低｜业务校验失败时 MCP `isError` 是否应为 true 未定义**：实现无论 `ok` 成功失败都返回 `isError:false`（`mcpValidateTool.ts:35-40`）；业务 ValidationResult 已标 `ok:false`，可解释为工具调用成功但校验失败。设计页和类型未规定 MCP 封装 `isError` 语义，暂不判为问题。

#### 文档、实现、类型、测试与边界核对

- `mcpValidateTool.ts:10-40` 要求并 trim `project`/`iterationId`，参数非法通过路由回 `-32602`；Workspace 的 `validateProject()` 返回 `ValidationOutcome`，类型含 `ok/errors/warnings`，MCP 结果加入 iterationId 并把两类诊断合并为 `diagnostics`。
- Workspace `compileProject.ts:31` 仅在 HTTP 编译状态 200 且 errors 为空时返回 ok；warnings 不阻断。`mcpValidateTool.ts:34` 只在 ok 时发布项目更新。`projectUpdates.ts:9-16` 采用进程内监听器；`projectUpdatesRoute.ts:12-14` 发送 `{ project }` SSE，UI 据此重新取快照，与文档和 ProjectUpdate 类型相符。
- 工具由 `mcpRoute.ts` 注册并分发；Gateway 只依赖 Workspace 的公开 `validateProject()` 和 Gateway 自身通知模块，未发现跨 Domain 私有实现导入、宽泛导出或本接口重复/废弃实现。
- `server.test.mjs`、`environmentIsolation.test.mjs`、App Bridge 合约测试及 Workspace/FileRules/Compiler 测试分别只覆盖列表、环境隔离、通知传输或下游校验；静态搜索未发现直接覆盖 Gateway validate 调用的测试。没有运行测试。

#### 后续待决事项

- **公开错误契约**：内部验证抛错时应映射 JSON-RPC error（例如 `-32603`），还是保留 HTTP 500？
- **失败诊断保证**：ValidationResult 的 `ok:false` 是否必须至少携带一条诊断，尤其是缺少项目文档的情况？
- **MCP 封装语义**：业务校验失败时 `isError` 是否继续为 false？
- **镜像策略**：三份 Gateway 设计副本是有意镜像，还是应指定唯一事实源？
- 测试树应以实际可定位的 Gateway 测试证据核验其 `[x]`；本轮不修改测试树、实现或测试。

### UI ENV → Layout → `framework-entry.md`

- **文档路径：** `_docs/_UI-ENV/Layout/framework-entry.md`
- **职责与实现范围：** 说明 Next 根页面/根 layout、全局样式及 `UI ENV/app` 薄路由清单的归属，并规定滚动条视觉样式。核对 Layout/framework 源码、app 路由适配器、FileRules 薄入口检查器和现有静态测试。
- **结论：** 有阻塞性问题（职责/架构文档与相邻公开边界冲突，需决策后方能确认设计闭合）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；相关 UI 源码和测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与待决事项

1. **阻塞｜API route 的 Backend handler 归属说法与代理架构直接冲突（已证实）**：本页 `framework-entry.md:5` 称 `UI ENV/app` 的 API “导出 Backend 对应处理器”。实际五个 `UI ENV/app/api/**/route.ts` 均从 UI 自身 `src/shared/bridge/backendProxy.ts` 导出 `proxyBackendRequest`，而该函数通过 HTTP `fetch` 转发到独立 Backend（`backendProxy.ts:3-24`）。相邻 `Context/project-context.md:15` 明确说 Next API Route 只调用 `proxyBackendRequest`、不 re-export Backend handler；`_docs/_Backend-ENV/FileRules/source-layout.md:9-12,26` 也要求 UI 通过 HTTP/JSON 代理且 API 处理器归 Backend Domain。影响：目前正式文档对跨 Environment handler/代理边界给出互不相容的表述，无法单凭该设计确认实际架构意图。需产品/架构确认后才能定正文应更正为 UI 侧代理 handler，还是架构意图本身另有变化；本轮不修改文档或实现。
2. **中｜薄入口检查已存在，但现有测试仅覆盖一个合成页面入口且不解析语义（已证实）**：检查器 `Backend ENV/src/FileRules/sourceOwnership.cjs:127-140` 以正则删除 import/re-export/静态配置后检查剩余文本，不解析 AST，也不验证导出目标；`Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs:450-466` 仅对临时 `app/page.tsx` 测直接 re-export 与函数体。它没有逐文件断言 `app/layout.tsx` 或五个 API route。影响：检查机制有直接测试，但逐入口及导出目标的语义覆盖有限；不能声称所有实际入口都有单独测试。
3. **低｜框架设计未说明跨 Domain 全局 CSS 装配职责**：`UI ENV/src/Layout/framework/layout.tsx:5-11` 在根 layout 中导入 Context、Documents、Diagram、Review 的 CSS，作为全局样式装配入口。本页声明框架负责全局样式但未说清其集中装配和跨 Domain 影响边界；源码布局规则允许公开依赖，因此不构成依赖违规。
4. **低｜实现 glob 的认领范围不够直观**：本页以 `UI ENV/src/Layout/framework/**` 声明实现范围，覆盖根 layout、page 和 globals.css；当前源码所有权测试只明确断言 `page.tsx` 的 owner（validateWorkspaceDocs.test.mjs:226-228）。glob 认领多文件本身被唯一索引支持，未发现已证实的重复认领；可发现性/逐文件核验不足作为维护项记录。

#### 文档、实现、类型、测试与边界核对

- `UI ENV/app/layout.tsx` 是指向 `Layout/framework/layout` 的薄 re-export；`UI ENV/app/page.tsx` 指向 `Layout/framework/page`；五个 API 路由均指向 UI shared bridge 的代理函数，没有在 UI 进程导入 Backend 源码。
- `globals.css:44-65` 的 scrollbar track/thumb/hover 颜色及 12px 宽高与设计值一致，未发现实际改变布局占位的规则。
- UI 与 Backend 文档工作区中的本页为同一 inode 的硬链接，当前内容一致；不是三个独立副本。测试覆盖仅静态检查文本约束，不代表 Next 构建或运行行为验证。本轮未运行测试。
- 静态资源 favicon 按框架资源处理；未发现针对本页职责的重复或废弃实现。

#### 后续待决事项

- **架构决策**：将 `framework-entry.md:5` 改为描述 UI 侧 `proxyBackendRequest` HTTP 代理，还是存在改变既定代理架构的意图？当前 `project-context.md` 与 `source-layout.md` 明确支持前者，但需维护正式设计的一致性。
- 是否要求把薄入口测试扩展到 `app/layout.tsx` 与 API route，并校验 re-export 目标语义；本轮不新增测试或运行测试。

### UI ENV → Layout → `workbench.md`

- **文档路径：** `_docs/_UI-ENV/Layout/workbench.md`
- **职责与实现范围：** 组合唯一 Context controller、Documents/Diagram/Review 与项目选择界面；管理左右及右侧 STAGES/CONTROL 分栏和跨 Domain 共享的比例持久化，并由宿主挂载 Documents scroll-edge observer。核对 FlowWorkbench、布局 hook、storage helper、相邻 Domain 端口及已有 Layout/Workspace 测试。
- **结论：** 存在一般改进项（无阻塞问题）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；相关 UI 代码和测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与疑点

1. **中｜旧 overview 比例仍是活动渲染输入（已证实的文档/实现差异）**：`workbench.md` 称“旧概览比例仅用于保存值的兼容归一化”；`layoutSettings.ts:9-11` 仍把 `stagesSplit` 注释为右栏最上旧项目概览比例，而 `FlowWorkbench.tsx:99-100` 用 `controlSplit / (1 - stagesSplit)` 计算 STAGES 的 flexBasis，实时影响 STAGES 与 CONTROL 的可见比例。影响：设计低估了旧字段对当前布局的实际作用；没有该渲染行为的测试锚点。
2. **疑点/低｜旧概览拖动算法无组件消费者，但保留测试引用**：`useWorkbenchLayout.ts:60-66,93` 仍导出 `dragOverviewStages`，`layoutSettings.ts:95-113` 保留 `splitOverviewStages`；当前 FlowWorkbench 只使用 `dragStagesControl`（`FlowWorkbench.tsx:37-42,106-118`），但 `persistWorkspace.test.mjs` 仍测试 `splitOverviewStages`。设计称当前只保留 STAGES/CONTROL 分隔。影响：运行时旧算法的维护价值和纯函数测试的契约归属未闭合；不能仅凭无组件调用者断言可以删除。
3. **低｜分隔条 ARIA min/max 与动态比例不联动**：`FlowWorkbench.tsx:110-112` 固定声明 22/55，而 aria-valuenow 由动态 `stagesSplit` 与 `controlSplit` 计算。非默认旧 overview 比例下，声明的可达范围与实际 clamp 计算未证明一致，可能降低辅助技术反馈准确度。
4. **低｜持久化合并与恢复时序缺直接测试**：`layoutSettings.ts:190-215` 将局部写入与既有 env/domain/design 字段合并；`useWorkbenchLayout.ts:31-51` mount 后恢复并在 hydrated 前禁止写回。现有 `persistWorkspace.test.mjs` 覆盖 clamp 和 split helper，但未直接锁定这些存储/React effect 行为。影响：设计承诺的重要状态边界缺少直接测试；测试未运行。

#### 文档、实现、类型、测试与边界核对

- `FlowWorkbench.tsx:19-28` 唯一挂载 `useContextController`，通过相同 workspace context 向 Documents、Diagram、Review 分发数据/回调；端口顺序来自 Diagram 的 `useDiagramPortOrder`，scroll-edge hook 由宿主挂载、实现归 Documents。
- 项目选择位于 STAGES 上方；右侧实际只有一个 STAGES/CONTROL separator。`useWorkbenchLayout.ts` 的初始比例、`layoutSettings.ts` 的 clamp 最小/最大值与文档数值一致。`writePersistedLayout()` 以既有存储值为基础保留未改字段；首帧默认值在 mount 恢复之前不会写回。
- `Present` 未由工作台装配。未发现本设计负责项目请求算法、Focus 或批注状态；这些分别由 Context/Review 等 Domain 提供。
- 已有 `persistWorkspace.test.mjs` 静态内容覆盖比例 clamp、分割 helper 和部分 Context 持久化；它不直接验证实际 flexBasis、局部 storage 合并或 hydration 写回时序。未运行测试。

#### 后续待决事项

- 正式设计应明确旧 overview 比例仍改变当前 STAGES/CONTROL 渲染比例，还是应把其用途限制为数据迁移；本轮不修改设计或布局行为。
- 确认 `dragOverviewStages`/`splitOverviewStages` 是兼容契约还是待退役的历史辅助函数；现有测试仍引用后者，暂不作废弃结论。
- 是否为 storage 局部合并、hydration 和旧 overview 对渲染比例的影响补直接测试；本轮不新增或运行测试。

### UI ENV → Context → `project-context.md`

- **文档路径：** `_docs/_UI-ENV/Context/project-context.md`
- **职责与实现范围：** Context 持有 UI 工作台实例的项目快照、ViewState、统一 Focus 和项目请求生命周期；协调 HTTP 快照/SSE、导航与 Review annotation reveal，结束时撤销迟到响应提交权。核对 controller/lifecycle/model/persistence、App Bridge DTO、Layout 装配及现有函数级测试。
- **结论：** 存在一般改进项（无阻塞性问题）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计引用的 Context、Layout 与测试文件无审查前差异；三处原有 Backend FileRules 差异无关且未触碰。未运行测试。

#### 发现与疑点

1. **中｜工作台生命周期和异步事件链缺少直接 hook/组件覆盖**：设计场景包括 Start/Update/End、latest-wins、卸载后迟到响应丢弃、SSE 命中重载及 End 撤销请求提交权；`useContextLifecycle.ts` 与 `useContextController.ts` 实现这些 React hook 行为，但已有 `persistWorkspace.test.mjs`、`model.test.mjs`、`documentNavigation.test.mjs` 和 App Bridge 合约测试主要覆盖纯函数、DTO 或下游协议，没有直接验证这些 hook 时序。影响：多项关键生命周期行为只有实现静态证据，缺少可回归的组件/集成测试；本轮未运行测试。
2. **低｜ViewState localStorage 读写往返及旧键兼容分支无直接测试**：`persistContext.ts:125-149,156-183` 读取/转换 focus 和旧 `environmentFocus` 字段并持久化；现有测试覆盖 `sanitizeViewState`、`resolveViewOnAccept`、`viewStorageKey` 等纯函数，但未直接验证 `readPersistedView`/`writePersistedView` 往返或旧键兼容。影响：设计声明的持久化兼容边界未被直接测试锁定。
3. **低｜“Present 已退役”与活跃 Diagram `present()` 命名相似**：文档指旧 Present 问答 UI 已退役；Diagram `requestControlFlow.ts:8,21` 的 `present()`/`PresentResult` 是活跃 L3→L4 绘制入口，被 `FlowDiagram.tsx:161` 调用。两者语义不同，不是实现冲突，但“Present 已整体退役”可能让读者误解为绘制入口也已删除。
4. **低｜Context 从 Documents 组件模块导入展示类型**：`model.ts:1-2`、`documentNavigation.ts:1` 以 `import type` 引用 Documents 组件模块的 EnvironmentDoc/ProjectDocView，构建后无运行时依赖。影响：Context 类型声明会随 Documents 组件路径变化；这是维护耦合，不构成运行时跨 Domain 依赖违规。
5. **疑点/低｜同名项目恢复优先级未在设计中排序**：`persistContext.ts:185-201` 对同名刷新优先采用内存 ViewState，否则读 localStorage；文档称恢复并消毒“内存或 localStorage”，未明确两者冲突时顺序。实现选择内存优先，未发现与文字直接冲突。

#### 文档、实现、类型、测试与边界核对

- Lifecycle hook 只表达挂载态 Start→Update，End 是卸载 teardown（`useContextLifecycle.ts:5-14`）。`useContextController.ts:36-38` 在实例卸载递增 generation；请求返回在提交前及 finally 阶段比对 generation（`:110,126,132`），实现 latest-wins 与撤销迟到提交权。
- SSE 只在事件 project 与当前 selected 相同才请求新快照（`useContextController.ts:144-155`）；project-update 无快照数据，符合 OpenAPI 事件契约。空选择清空 Project/ViewState，失败进入含 error 的空 WorkspaceProject（`:84-89,125-135`）。
- Focus target 解析由 Context model 承担；DOM/MutationObserver 只用于视觉呈现（`useContextFocus.ts:6-35`）。快照刷新对 active Stage/父级不变时保留用户显式目录浏览位置（`useContextController.ts:384-395`）。
- `model.ts` 与 `documentNavigation.ts` 跨 Domain 引用 Documents 的类型均为 type-only；`shared/bridge/**` 未导入 Backend 文件。旧 getInterfaceSteps 适配未见源码残留；活跃 Diagram `present()` 是另一用途。
- `persistWorkspace.test.mjs` 覆盖部分状态清理/恢复纯函数，model 与 documentNavigation 测试覆盖 Focus 目标解析；它们不覆盖 React 生命周期及 HTTP 请求竞态。未运行任何测试。

#### 后续待决事项

- 是否需要组件/集成层测试锁定 latest-wins、卸载后响应丢弃、SSE 触发和 End 释放；具体测试归属应在测试计划中决定。
- 是否为 `readPersistedView`/`writePersistedView` 往返和旧键读取兼容补直接测试。
- 可在文档区分退役 Present 问答界面与活跃 Diagram `present()` 渲染函数，并明确同名刷新时内存与 localStorage 的优先顺序；本轮不改设计。

### UI ENV → Context → `project-selection.md`

- **文档路径：** `_docs/_UI-ENV/Context/project-selection.md`
- **职责与实现范围：** 展示项目目录选择器、当前选中项、加载状态及目录错误；用户选择通过回调交给 Context 控制器。核对 `ProjectDockBar`、Next server page props 下传、Context 调用点、App Bridge 类型以及测试归属。
- **结论：** 存在一般改进项（无阻塞问题）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计引用源码与测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与疑点

1. **中｜形式化事件图与实际 props 列表传递不一致**：`_docs/_UI-ENV/_UI-ENV.md:53` 将 `App.In.ProjectCatalog → showCatalog()` 画为输入事件；实际 `UI ENV/src/Layout/framework/page.tsx:3-15` 在 server page 获取 `/api/projects` 并通过 props 传至 FlowWorkbench 与选择控件，未见事件总线传递。影响：形式化图与真实数据流模型存在歧义，后续实现者可能据图构建不同的传递边界。
2. **中｜测试树与设计/顶层图的 Domain 归属不一致**：`_docs/test/_UI-ENV.md:5-10` 将 `showCatalog()` 放在 Layout 下；`project-selection.md` 位于 Context，Context 主文档指向本设计（`Context.md:21-23`），UI 顶层图也将其列在 Context（`_UI-ENV.md:48-56`）。影响：测试责任与实现/设计责任不一致。
3. **高｜测试树将选择器行为标记完成但无对应 UI 行为测试**：测试树 `_docs/test/_UI-ENV.md:7-10` 标记“显示项目列表/列表错误可见”为完成；静态搜索 `UI ENV/test` 未找到针对 `ProjectDockBar`、`showCatalog`、`initialListError`、键盘/无障碍选择行为的测试。App Bridge 合约测试只校验 wire DTO，不执行选择器。影响：列表显示、错误可见、空目录区分及选择回调行为缺少直接测试证据，测试树状态缺少可定位支持。
4. **低｜伪代码接口输入与组件 props 类型表述不一致**：设计称接收完整 `ProjectCatalog`；`appBridge.ts:15` 的 Catalog DTO 包含 `{projects, root}`，而 `ProjectDockBar.tsx:3-9` 只收 `projects: string[]`、`listError`、其他 UI 状态与 `onSelect`。Next page 已提取目录字段，因此功能流程可闭合；不一致仅在接口文字。
5. **低｜无障碍要求依赖原生 select 而未形成设计约束**：`ProjectDockBar.tsx:20-25` 使用原生 `<select>` 并有 aria-label，当前具备原生键盘交互；设计未明确保留键盘/焦点可达要求，若未来改为自绘控件可能丢失该属性。

#### 文档、实现、类型、测试与边界核对

- `ProjectDockBar.tsx:20-33` 显示 select、loading 与 `listError`；选择只调用 `onSelect`。`FlowWorkbench.tsx:96` 将回调交给 `workspace.requestProjectSnapshot`，控件本身不请求或接纳快照。
- `framework/page.tsx:6-15` 将非 ok/异常作为 `initialListError` 传下；目录缺省为空数组。控件在错误非空时可见呈现，因此错误与成功但空列表没有混淆。
- 项目是否可由 URL 选择及无效 URL 的行为由 `project-context.md` 的控制器负责，本设计未重复认领；选择器实现无 ProjectSnapshot wire 契约或 Backend 运行时导入。
- 已有 App Bridge contract test 覆盖 `ProjectCatalogDTO` 等协议结构，但无选择器 UI 行为测试。未运行测试。

#### 后续待决事项

- 确认顶层图中的 ProjectCatalog 是 props 数据源的形式化表示，还是仍要求事件投递；将两者的文档语义统一。
- 确认 `showCatalog()` 的测试树归属应为 Context，还是设计/接口图应改归 Layout。
- 是否补齐项目列表、错误/空目录状态与选择回调的组件测试，以及显式键盘可达要求；本轮不修改测试树或新增测试。

### UI ENV → Documents → `design-distribution.md`

- **文档路径：** `_docs/_UI-ENV/Documents/design-distribution.md`
- **职责与实现范围：** Environment/Domain/内部设计三层统计导航，使用 Backend 源码归属统计按后缀筛选并绘制行数扇区、文件数外弧；选择同步到 Context Focus。核对 `DomainDesignDistribution`、EnvironmentPanel 调用、统计 DTO 来源、Documents CSS 和现有测试树。
- **结论：** 存在一般改进项（无阻塞问题）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；组件、调用方和 CSS 无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与疑点

1. **中｜三层导航、筛选、SVG 比例/避让、键盘及 Focus 无对应测试**：静态盘点 `UI ENV/test` 未发现 `DomainDesignDistribution` 或三层分布行为用例；测试树亦未为该组件声明测试项。影响：后缀投影、行数/文件数比例、弧线避让、键盘切换与导航属性目前缺自动化回归证据。测试未运行。
2. **疑点/低｜统计后缀集合变化会重置用户筛选**：`DomainDesignDistribution.tsx:58-60` 初始全选并在 `suffixKey` 改变时重新设置全部后缀。文档只承诺“首次进入默认全选”，未约定更新统计数据/后缀集合变化时是否应保留已取消项；当前行为为实现事实，用户预期未决。
3. **低｜外弧 336° 总扫角未写入设计**：组件外弧按文件数比例绘制但总角度用 336°（`DomainDesignDistribution.tsx:81`），各项相对比例保持一致。影响：实现有未记录的展示常数；可确认它是正式留白还是实现细节。
4. **低｜已禁用测试状态点后仍残留 status 传参和样式**：设计及组件不展示测试状态，但 `EnvironmentPanel.tsx` 调用仍向分布项传 status，`documents.css:2443-2445` 保留对应 `.doc-tab-status` 规则。影响：无行为错误证据，属于可能无效的旧样式/参数维护负担；未据此推断可删除。
5. **低｜分布组件从兄弟组件文件导入类型**：`DomainDesignDistribution.tsx:4` 以 `import type` 从 `EnvironmentPanel` 获取 `EnvDomain`。只产生编译期依赖，不形成运行时 Domain 耦合；但组件类型来源在层次上反向依赖调用方模块。

#### 文档、实现、类型、测试与边界核对

- 组件逐层合并 `resolvedImplementationFileStats` 并以真实路径去重；筛选使用独立状态，未改变 activeId/Focus；“无后缀”单独分类。Domain 内部设计颜色顺序、零总量空态、行数扇区/文件数弧、同色中心对齐和碰撞时外推半径均与实现相符。
- 键盘 Home/End/方向键及 tab 焦点切换已在 `DomainDesignDistribution.tsx` 中实现；data-env/domain/internal-file 属性用于 Context Focus/highlight。组件紧凑尺寸、换行后选中行置底及 CSS 框体尺寸与文档相符。
- Environment/Domain 层颜色由调用方提供，内部设计顺序色由本组件提供；该数据边界与源码统计归属清楚，未发现跨 Domain 私有实现导入或宽泛导出。
- 文档没有声明此组件测试树标记，故不存在标记/实现冲突；实际行为覆盖为零。未发现足以证明组件重复或废弃的证据。

#### 后续待决事项

- 后端统计快照变化、后缀集合变化时，是否应保留用户取消的 suffix 选择？
- 336° 外弧角度是否为应写入设计的固定视觉契约？
- 可按维护需要清理或确认残留 status 参数/CSS 归属；本轮不删代码。
- 是否将筛选、比例、避让、键盘及 Focus 行为加入测试计划；本轮不新增或运行测试。

### UI ENV → Documents → `docs-surface.md`

- **文档路径：** `_docs/_UI-ENV/Documents/docs-surface.md`
- **职责与实现范围：** 编排 Project/Environment/Domain 文档阅读层级、Markdown/Type 引用、测试树、唯一 Focus 投影、Interface 展开联动、设计摘要、滚动边缘提示与正文样式；子视图算法分别归 source-tree、interface-pseudocode、design-distribution。核对 Documents 主组件、Context 边界、CSS/hooks 和既有测试。
- **结论：** 存在一般改进项（无本单元阻塞问题；含 Focus/展开行为待决项）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计涉及源码、CSS 与测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。只做静态审查，未运行测试。

#### 发现与疑点

1. **中｜内部设计切换时的 Interface 展开/Focus 清除行为有两种路径**：分布导航点击切换设计时 `EnvironmentPanel.tsx:620-621` 显式清空本地 `expandedIfaceSig`；外部 Focus 改变 `resolvedDesignTab` 时，`EnvironmentPanel.tsx:473-487` 会优先沿用可由新设计认领的旧 `expandedIfaceSig`，或回退到新设计的首个接口。`docs-surface.md:45` 要求若不再明确选中同一 Interface 则清除 `expandedInterface`；`project-context.md:125-127` 又规定未显式选择 Interface 时将该设计首个接口作为统一 Focus。影响：不同入口的 UI 展开与 Context Focus 语义未闭合，需产品/设计决策；不据此认定某一路径必然错误。
2. **中｜测试树归属和设计实现清单不自洽**：`docs-surface.md:88-90` 规定 TestsTree 行为，但文档实现文件列表（`:3`）没有 `TestsTree.tsx`；`TestsTree.tsx:2` 依赖 Context 类型，测试树 Focus/testId 行为实际在 `project-context.md:123-125` 定义。影响：TestsTree 是 Documents 的展示组件，还是 Context 持有行为契约/源码归属，当前文档索引未说清。
3. **中｜多项阅读 UI/观察器契约缺 DOM/行为测试**：静态核查的现有测试覆盖 Context 纯函数/投影与 Review 布局，但没有 DOM/渲染用例覆盖 scroll-edge 四向判定及 observer 清理、scrollbar-gutter、Markdown 围栏标题投影、TypeRichText 到 Review 的 reveal、Environment 三 Tab，或上述设计切换的展开清除。影响：多项文档承诺只有静态实现证据，CSS/DOM 行为缺直接回归覆盖；未运行测试。
4. **低｜代码注释仍描述已移除的概览页签**：`ProjectOverviewCard.tsx:19` 注释提及 to-do/历史/测试页签；`EnvironmentPanel.tsx:128` 注释提及 Domain to-do/历史；当前 `docs-surface.md:32-36` 与实际渲染仅简介/状态不符。影响：旧注释可能误导维护。
5. **低｜实现清单中的未使用导入清理尚未完成**：`docs-surface.md:72` 要求整理未使用导入；`EnvironmentPanel.tsx:15` 导入 `parseOverviewSections`，本文件无调用点（实际调用在 `OverviewSectionsView.tsx`）。影响：源码清理承诺未落地，无行为影响证据。
6. **低｜展开状态表述区分不清**：`docs-surface.md:43` 称 Interface 展开由 `focus.interface` 派生，`:68` 又称 EnvironmentPanel 保留本地“方法展开”状态；源码确有 `expandedIfaceSig` 本地状态（`EnvironmentPanel.tsx:461-487`）。可能是图形派生展开与文档本地方法展开两种不同状态，但文档未清晰命名区分，需与第 1 项统一语义。
7. **低｜TestsTree 缺省选中第一条测试的规则未在本篇说明**：`TestsTree.tsx:14` 在 `testId` 缺省时显示首条测试；Context 文档 `project-context.md:125` 已定义该规则，本篇只描述测试树与 Focus 同步。影响：单独阅读 Documents 设计时需跨页查找；不构成仓内契约冲突。

#### 文档、实现、类型、测试与边界核对

- Environment 简介三 Tab、Project/Environment/Domain 简介展示、原生 `details/summary` 设计摘要、Markdown 标题由 Backend 投影、滚动留白/gutter/border-box、边缘渐隐 observer 清理、TypeRichText/TypeHover 的类型定义查看及 Review reveal、测试树显示状态、分布导航和唯一 Context 投影均可在已认领实现中找到对应逻辑。
- `EnvironmentPanel` 消费 Context 的 `view`，不持有 active Environment/Domain/Interface 的另一份状态；局部 `expandedIfaceSig` 与 Focus 图形投影的关系需按上项厘清。滚动边缘 observer 属 Documents，分栏比例持久化从 Layout 读取，跨 Domain 职责整体有调用证据。
- `docs-surface.md:18` 指向 `../Layout/workbench.md` 的相对链接有效；目标 `_docs/_UI-ENV/Layout/workbench.md` 存在。该点曾由 Cursor 误报，主 Agent 已在同案要求核正，最终不记为问题。
- 静态检查显示既有测试是纯函数/投影或 Review 布局测试，不覆盖本设计的大多数 DOM/CSS行为；未运行测试。类型与类型预览共用实现，不据双入口认定重复实现；未发现足以确认组件废弃的证据。

#### 后续待决事项

- 明确切换内部设计文件时，外部 Focus 导航是否应清除旧本地方法展开；与 Context“未显式选择时选择首接口”的规则一并决定。
- 明确 Focus 派生的 Control Flow 展开与文档组件本地 Interface 展示状态的不同名称/边界。
- 决定 TestsTree 的源码/设计契约 owner；并按测试计划考虑加入 DOM/观察器及 Markdown/Type reveal 行为覆盖。本轮未改变正式设计或测试。

### UI ENV → Documents → `interface-pseudocode.md`

- **文档路径：** `_docs/_UI-ENV/Documents/interface-pseudocode.md`
- **职责与实现范围：** 展示后端交付的 Interface 原始步骤与 segmentation，投影 stepId/sourceFile 编号，并在可见 Interface 展开时将伪代码组连接到图上锚点；不生成替代身份、不负责源码树或分布算法。核对 `InterfaceExplanation`、`PseudoDiagramConnectors`、SourceTree 编号、App Bridge schema 与 Diagram 几何测试边界。
- **结论：** 存在一般改进项（含跨层类型真相待决，无已证实阻塞行为）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本单元 UI 源码与测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与待决事项

1. **高｜伪代码/跨栏连接行为没有组件渲染测试**：未发现渲染 `InterfaceExplanation` 或挂载 `PseudoDiagramConnectors` 的 UI 测试。现有 `expandInterfaceInScene.test.mjs` 验证 Diagram 投影/几何，App Bridge fixture 验证 DTO 样本；均不执行 Documents 组件。影响：完整步骤顺序、分隔符与正文分组、Markdown/等宽字体选择、stepId 属性、缺失 ID 不补造、空 Scene 不连线和跨栏锚点连接没有组件级回归证据；测试树也未列此 UI 单元。未运行测试。
2. **中｜同 basename 源码会导致伪代码来源编号错误**：`InterfaceExplanation.tsx:32-39` 将 `sourceFiles` 按 basename 建 Map，重复 basename 后项覆盖前项；同文件依据完整路径及原数组索引编号（`SourceTree.tsx:6-25,44-49`）。若两个目录有同名源码文件，step 的 sourceFile 仅匹配 basename 时可能指向错误编号，破坏文档“圆标与源码树编号对应”契约。此为可由代码路径证明的潜在边界，当前无对应测试。
3. **中｜Documents Interface step 类型文档与实际源数据类型不同，需确定各层真相**：Documents 内部 `EnvironmentPanel.tsx:85-91` 的 `InterfaceBodyStep` 含 `sourceFile`、可选 `stepId`，无 `index`；`_docs/_UI-ENV/Documents/types.md:5-16` 却把 InterfaceBodyStep 来源指向 Diagram `expandInterfaceInScene.ts:5-11`，该类型含 `stepId/index` 而无 `sourceFile`。OpenAPI 已将 ProjectSnapshot `InterfaceStep`（`:1103-1112`，含 sourceFile/stepId）与投影后的 `ExpandedInterfaceStep`（`:1092-1102`，含 sourceFile/stepId/index）分成不同 schema。影响：Documents Types 文档未准确描述其组件输入，也未说明与 Diagram 扩展步骤的类型区分；需跨层类型契约确认。
4. **低｜组件用 basename 匹配也构成类型身份约束缺口**：Documents 步骤的 `sourceFile` 来源路径是否必须唯一对应 `sourceFiles` 列表，现有类型未表达唯一性；与第 2 项相连，属于输入契约未明确。
5. **低｜连接层轮询频率属持续成本**：`PseudoDiagramConnectors.tsx:223-230` 为检测位置变化使用 16ms interval，并在几何不变时避免重绘。它清理 interval/event listener/overlay，未发现泄漏证据；页面存活时仍持续比较几何快照，记录为低优先级性能/维护观察。

#### 文档、实现、类型、测试与边界核对

- `InterfaceExplanation.tsx:41-44,57-75` 将 groups/separators 按后端 step index 合并排序；渲染组与分隔符均保留步骤。`stepId` 缺省时写入 undefined，不创建替代 ID；非调用说明走 MarkdownView，调用语法走等宽呈现。
- `PseudoDiagramConnectors.tsx` 按可见组与对应 anchor 生成 overlay；缺 group/anchor 时跳过，Scene 不含 Interface 时不画线；监听 invalidation 并在卸载时清理。其调用 Diagram overlay routing 是 Documents/Diagram 跨栏连接，不存在第二份 route 实现证据。
- SourceTree 按完整文件路径构建索引；InterfaceExplanation 按文件 basename 关联，形成第 2 项潜在错配边界。现有 Diagram 几何测试不等同于本组件渲染测试。
- 类型 schema 区分快照步骤和展开投影步骤；本页以 `InterfaceBodyStep` 与 Documents Types 文档形成未闭合的步骤模型。未发现宽泛导出或足以确认废弃的实现。

#### 后续待决事项

- 明确 Documents 原始 InterfaceStep、Diagram ExpandedInterfaceStep 与 App Bridge 两个 schema 的类型权威关系；确认 Documents Types 应描述哪一种输入及来源编号字段。
- 是否要求组件级测试覆盖行顺序、stepId/sourceFile badge、空 Scene、连接锚点和生命周期；本轮不新增或运行测试。
- 确认 sourceFile 对同名 basename 的身份规则；未确认前不改变数据或编号算法。

### UI ENV → Documents → `source-tree.md`

- **文档路径：** `_docs/_UI-ENV/Documents/source-tree.md`
- **职责与实现范围：** 将当前内部设计后端解析的源码路径/行数统计变为可折叠目录树；负责层级、排序、编号、行数与最大文件相对背景柱，不负责 Interface/伪代码。核对 `SourceTree.tsx`、EnvironmentPanel 传入列表与 FileRules 源码顺序，以及现有测试归属。
- **结论：** 存在一般改进项（无已证实实现缺陷）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；SourceTree、调用方与相关测试无审查前差异。三处原有 Backend FileRules 差异未触碰；测试未运行。

#### 发现与疑点

1. **中｜SourceTree 排序、压缩、编号及背景比例没有行为测试**：全量搜索 UI/Backend 测试未找到 `buildSourceTree` 或 `SourceTree` 用例。Backend 的 `validateWorkspaceDocs.test.mjs` 覆盖的是源码归属和统计生成，不执行本组件。影响：单支目录压缩、同层排序、编号保留、重名文件 key、零行和 maxLines 边界无本单元自动化回归证据。
2. **疑点/低｜名称 tie-break 与 Backend 完整路径排序键不同**：SourceTree 同行数时按 basename `name.localeCompare()` 排序（`SourceTree.tsx:29-30`），Backend 源列表按完整文件路径排序。由于同目录内 basename 唯一，未发现本层同级文件发生歧义；是否要求排序规则跨层完全一致，需在设计语义上确认。
3. **疑点/低｜零行文件和无子项目录是否保留未在设计说明**：实现把零行文件保留并计入树（其贡献为 0）；空统计会形成 0% 背景柱（`SourceTree.tsx:11-12,44-45`）。设计未说明零行源码的显隐，也未约定是否显示后端空目录。影响仅限边界数据呈现，当前没有错误证据。

#### 文档、实现、类型、测试与边界核对

- `buildSourceTree()` 用输入文件数组 index 保存稳定编号，完成展示排序后仍显示该编号（`SourceTree.tsx:6-32,47`）；目录按后代 totalLines 排序，文件按自身 lineCount 排序，同值以名称排序。压缩仅在无文件且恰有一个子目录时向下展开（`:35-42`）。
- 文件 key 与目录 key 使用完整相对路径（`:43-44`）；叶子背景柱按文件行数/maxLines 计算且除零返回 0（`:44-45`）。EnvironmentPanel 提供当前文档文件与 lineCounts/maxLines，使用范围闭合。
- SourceTree 无跨 Domain 导入；其路径树与 design-distribution 的统计投影职责不同，未发现重复算法。现有测试树未列此单元行为用例。

#### 后续待决事项

- 是否将排序/折叠/编号/重名/零行/maxLines 契约加入 Documents 测试计划；本轮不新增或运行测试。
- 确认是否要求 tie-break 与 Backend 完整路径排序键一致；确认零行源码和空目录的显示语义。

### UI ENV → Diagram → `flow-animation.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/flow-animation.md`
- **职责与实现范围：** 对已编译 Scene/执行树做宿主隔离的 SVG morph、逐步 reveal、lit/await/光点及 Stage IO 时间轴动画；不推导调用关系。核对 morph/pathSpark/animationWait/Stage IO 生命周期及相应单元、几何和组件测试边界。
- **结论：** 存在一般改进项（实现核心路径基本一致；多项核心行为缺少直接验证证据）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；相关动画源码与测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。测试未运行。

#### 发现

1. **高｜宿主 generation/串行/取消契约没有直接测试**：`morphSvg.ts:384-396,696-724` 通过 WeakMap 为每个宿主管理 generation、chain、AbortController；现有 `animationWait.test.mjs` 只测试等待 helper 的 signal，不测试 morph 宿主之间互不取消、切换 generation 或队列让出。影响：文档首要并发/隔离契约没有直接测试锚点。
2. **高｜reduced-motion 最终提交路径没有测试**：`morphSvg.ts:419-432` 在 reduced motion 下直接 replaceChildren/refit；未见测试断言最终场景提交且端点、Overlay、导航和滚动保持。影响：无动画分支关键可见行为只能静态核对。
3. **高｜await 动画重复播放恢复高度没有测试**：`pathSpark.ts:305-337` 缓存 fullH、推进中修改 height、结束恢复完整高度；现有 awaitBars 用例只测几何，不驱动动画重复/取消路径。影响：设计承诺的播放后恢复缺少验证。
4. **高｜morph/pathSpark 异常与取消的完整清理缺直接测试**：粒子 `finally` 清理见 `pathSpark.ts:388-390,456-473`，morph 状态在 `morphSvg.ts` `finally` 收尾；现有帧 helper 测试涵盖单个 draw 异常，但未驱动真实 morph/pathSpark 取消或异常并断言粒子、clip、transform/opacity 和宿主布局状态恢复。
5. **中｜Web Animation 等待器统一的设计表述与主 morph 实际路径不同**：文档称 Web Animation 等待统一处理 finish/cancel/预取消并清理 fill，且 IO 标签使用同一工具；`settleAnimation()` 只在部分 Stage IO appear 使用（`stageRailOverlay.ts:47-48`）。主 morph 用 `Promise.race([finished, wait(...)])`（`morphSvg.ts:601-607`），再由 `clearMorphInline` 清样式。行为有清理路径，但机制与“统一等待器”措辞不完全一致。
6. **中｜drawing-id 一对一配对逻辑无测试**：`morphSvg.ts:70-84` 以身份 Map 配对，不依赖出现顺序；`drawingIdentity.test.mjs` 只验证身份盖章，没有覆盖 pairItems 配对。影响：身份匹配错误/重复值行为缺直接回归保护。
7. **中｜逐帧视觉连续性与帧率没有证据**：现有测试包含单元时钟和几何断言，但没有组件级或真实视觉连续性验证。设计 `flow-animation.md` 明确声明扫描计数不等于帧率/视觉证据，因此记录为验收证据缺口，未把测试文件存在写成实际通过。

#### 文档、实现、类型、测试与边界核对

- 宿主 session、串行队列和中断逻辑位于 `morphSvg.ts:384-396,696-724`；帧/动画等待与监听器清理归 `animationWait.ts`。坐标转换由 `morphGeometry.ts` 提供，执行树排序与 path 索引由 `morphGeometry.ts`/`sceneIndex.ts`/`pathSpark.ts` 消费。
- lit/光点共用 path step 进度；await track 有完整高度快照并在 `finally` 恢复；Stage IO 在主树前后缀中调用 intro/outro 并于 finally finish。实现未见额外推导调用关系。
- 已有 animationWait/animationFrames 测试仅覆盖时钟/等待辅助；morphGeometry/pathSpark/overlay/drawingIdentity 覆盖纯几何、索引或身份辅助；FlowDiagram 组件测试未覆盖动画播放。测试均未运行。
- **低｜主 morph 未统一使用 settleAnimation** 已作为第 5 项文档/实现语义差异记录；后续需确认应统一等待机制还是放宽文档表述。

#### 后续待决事项

- 确认“统一等待工具”是要求主 morph 也使用 settleAnimation，还是文档仅需描述 `clearMorphInline` 恢复 fill 样式。
- 按测试计划决定是否补宿主隔离/中断、reduced motion、await 重复恢复、异常清理、pairItems 和视觉连续性证据；本轮不新增或运行测试。

### UI ENV → Diagram → `geometry-control-scene.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/geometry-control-scene.md`
- **职责与实现范围：** 将 Compiler sequenceModel 与显式 SceneMeta 转换为 UI FlowScene，并运行多轮空间布局、折叠/端点 pin、await/lit、Stage IO、Interface 展开与最终 overlay 几何固化。核对所列 geometry 子模块、流程元数据类型、跨层输入边界和 fixture/真实文档测试。
- **结论：** 存在一般改进项（主布局管线基本一致；有语义默认与容错位置需补充说明）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本单元所有权代码、布局源码与测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与疑点

1. **中｜buildSceneMeta 的 active 默认回退未在文档说明**：`buildMeta.ts:5-21` 在 `openStages` 缺失时用 `vm.stages` 生成全部 active Stage（`:9`）；文档说它只适配集合、不生成新语义，没有描述该默认。`activeTabs` 默认空集有 fixture 断言，但 active/openStages 回退未见对应测试。影响：缺字段输入会引入可见状态默认，需说明其来源/预期。
2. **中｜缺失上游 ID 的最终失败点未标明**：`fromGraph.ts:107,165-166,215-220` 对 note/message/decision ID 使用非空断言；布局时不验证，identity 构造最终在 `drawingElements.ts:49` 才抛错。文档指出容错路径不能表述为严格身份校验，但未说明失败延后至最终绘制索引阶段，影响错误定位。
3. **中｜Interface 展开对 module actor 的筛选没有写入文档**：`expandInterfaceInScene.ts:13-25` 只匹配 role=interface 且 actor.kind=`module` 的 note；这是文档“当前接口不可见时返回空展开目标”之外的具体可见性限制。影响：对其他 actor kind 的同目标 note 会返回空结果；该限制可能是设计意图，需明确而非判定行为错误。
4. **疑点/低｜临时 await 范围与最终 await 激活共用函数但文档仍写待验证**：`fromGraph.ts:378-390` 与 `:457-469` 都调用 `buildAwaitActivations`，一个服务 frame 计算、另一个服务最终激活绘制；两次输入位置不同。文档仍称共用计算需验证，和代码现状描述不同，需决定文档记录实现事实还是保留为后续验证要求。
5. **疑点/低｜Interface 展开框不在固化的 overlay obstacle 中**：`retainOverlayGeometry()` 在 `finalizeScene()` 内于 `projectScene.ts:13` 返回后、Interface 展开之前执行（`projectScene.ts:14`）；展开锚点因此不在 `overlayObstacles` 中。几何顺序与本文文档一致，但其对另一份 overlay-routing 设计的影响应按跨设计边界确认。

#### 文档、实现、类型、测试与边界核对

- `finalizeScene()` 的标记 stub→临时 await→frames/tabs→Stage IO 占位→节奏/适配/压缩→materialize/pin/refit→最终 lit/await→Stage IO 连接→retain overlay→扩展场景顺序，与文档第 7 节多轮几何处理描述一致；`projectScene()` 之后添加 Interface 展开、标签位置和 drawingElements。
- stayEdges 由显式序列/身份投影为 activation，缺少 from/actor 不按邻近几何猜测；Interface 展开只在 note 上增加范围/锚点，不增加业务 messages。Overlay obstacle 身份只在一次场景内使用与文档边界相符。
- 颜色、显示名、Scene 类型及 UI shared Bridge DTO 的来源与文档职责一致；geometry 文件未发现直接 Backend runtime import。geometry-control 场景不与分布统计重复做同一套路径树算法。
- fromGraph/frameGeometry、pipeline、stageRail、rhythm、tightenActors、expandInterface、awaitBars/litTimeline 测试覆盖多为 fixture/纯几何；pipeline 使用真实文档检查部分全链数值与身份，但没有真实画面/逐帧证据。文档验收场景中长标签、实际 Human/branch 画面、Overlay obstacle 输出和视觉比较不能据此声称通过。测试未运行。

#### 后续待决事项

- 确认 buildMeta 的 `openStages` 缺省语义和 module actor 展开过滤应否作为正式文档约定。
- 确认是否把 ID 缺失时最终索引阶段抛错的位置写入故障路径说明。
- Overlay obstacles 不含后置 Interface 展开框的行为应由 geometry-control 与 overlay-routing 的边界共同确认。
- 文档所说 await 计算可否复用需要验证，应改为当前实际共用情况还是保留为未确认设计假设；本轮不修改文档。

### UI ENV → Diagram → `geometry-stage-map.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/geometry-stage-map.md`
- **职责与实现范围：** 对 Backend 编译的 StageMapTopology 在当前页面内布局状态、端口、出口、转移边、Entry 与汇入箭头；ControlPortOrder 仅重排展示，不增删拓扑。核对 ELK 布局、几何后处理、渲染消费和现有 StageMap 用例。
- **结论：** 存在一般改进项（核心身份/拓扑契约有测试证据；细节边界/几何同步需补充）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；StageMap 布局源码、Backend topology、调用方及测试无审查前差异。三处原有 Backend FileRules 差异无关、未触碰。未运行测试。

#### 发现与疑点

1. **中｜Control/声明序端口重排后，ELK 折线中间弯点保留旧端口位置**：`stageMapLayout.ts:541-554` 的 `enforceSideOrder` 交换 port y 顺序；其后输出边只修正首尾端点（`:670-675`），ELK 预先计算的中间 bendPoints 未重算。影响：端口重排与原折线内部几何可能不一致并产生交叉；现有测试没有覆盖该组合。设计第 5 步只描述端口内收与折线转换，没有记录该后处理。
2. **中｜前后端 event label 缩写规则不同，可能令 ControlPortOrder 匹配失败**：StageMap 前端 `shortEvent()` 只裁剪 `/src/Projection/` 路径（`stageMapLayout.ts:118-124`）；Backend `stageTopology.cjs:1-12,31-39` 对名称按 `.` 取末段，并可在重名时用域名限定标签。排序匹配由前端 `shortEvent(item.eventLabel) === output.eventLabel`（`stageMapLayout.ts:427-433`）。影响：`domain.interface` 等限定标签在前端可能无法与后端的短标签规范匹配；现有简单名称测试未覆盖此格式。
3. **低｜输出“文本定位信息”表述过度**：设计输入/输出段称结果含文本定位信息；`StageMapLayout` 类型 `stageMapLayout.ts:91-100` 只输出中心坐标，实际文字偏移在 `StageMap.tsx:108-112` 渲染层计算。影响：文档略高估此几何结果对象职责。
4. **低｜buildStageMapEdges 兼容入口不接受 ControlPortOrder**：`stageMapLayout.ts:702-720` 固定以 null 调用 `buildStageMapLayout` 后抽取摘要，无法传递端口显示顺序。未发现当前调用方依赖该排序，记录为兼容 API 能力限制，不判为现有行为故障。
5. **疑点/低｜跨页拓扑边会静默跳过**：`stageMapLayout.ts:637-643` 找不到当前页面目标 port 时 `continue`；Backend 页面切分理论上保证 topology 与 page stages 一致，但前端无断言/提示。影响仅在输入违反上游契约时隐藏边，当前无生产违约证据。

#### 文档、实现、类型、测试与边界核对

- 缺少 compiled topology/身份直接报错（`stageMapLayout.ts:414-418`）；ControlPortOrder 仅对当前页合法 Stage 应用，保留未匹配端口且不会补造端口；虚拟 Entry 仅在有 `fromStage:null` 链接时建立，身份与真实 Stage 不冲突。
- 同名跨域目标使用完整 domain/interface 契约；condition 只随拓扑边携带、不作为文字显示；合流箭头按入口/几何去重；缺失 ELK 路径点会回退直线。`buildStageMapEdges` 复用完整布局而非另造拓扑。
- `stageMapModel.test.mjs` 使用真实 IR 与 Backend StageMapTopology 构造，覆盖多输入、确定性转移、条件出口、merge arrows、父子页面、Control 顺序、跨域同名、身份稳定和特殊对象键；属于布局语义测试，不是浏览器实际画面/字体连续性验证。该文件未测试端口重排后的中间弯点一致性或限定事件名缩写差异；测试未运行。

#### 后续待决事项

- 确认是否把 `enforceSideOrder` 的真实后处理写入文档，并检查其与 ELK 边弯点同步的验收归属。
- 确认 front/backend shortEvent 标签规则是否应完全一致，以便锁定 ControlPortOrder 的公共显示排序语义。
- 文档是否应将“文本定位信息”改为端口/出口中心坐标；兼容摘要入口是否需支持端口排序留作接口维护决定。本轮不修改实现/设计。

### UI ENV → Diagram → `overlay-routing.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/overlay-routing.md`
- **职责与实现范围：** 维护一次布局中的 SVG/宿主坐标映射、Stage IO 与 Interface 展开锚点、占位障碍快照和共用曲线路由，并通过实际端点几何变化更新 Documents 伪代码引线。核对路由器、障碍快照、Stage IO/Interface overlay、Documents 引线及现有几何/渲染测试。
- **结论：** 存在一般改进项（坐标与曲线路由主路径可定位；障碍完整性与多线避让未闭合）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；本设计涉及的几何/渲染源码与测试无审查前差异。三处原有 Backend FileRules 差异未触碰；未运行测试。

#### 发现与疑点

1. **高｜已画 Stage IO 曲线未成为后续曲线障碍（已证实）**：`stageRailOverlay.ts` 按端点 Y 逐条调用 `routeOverlayCurve(..., obstacles, ...)`，绘制后只 append path，没有将曲线采样加入后续障碍。文档明确要求每条已画引线成为后续曲线障碍。`stageRail.test.mjs:146-152` 还确认同源多个出口共享 sceneEnd，只错开 socket 孔位。影响：后绘曲线没有依据前一条曲线做路径避让，可能复用或重叠路径，违背明确的防重叠约定；该组合未见渲染路由测试。
2. **中｜障碍快照没有标签矩形（已证实）**：`overlayGeometry.ts:14-46` 固化 actor、note、decision、activation 与 message wire 矩形，但未生成 `kind: "label"` 障碍。渲染层还会绘制消息标签、hop payload、事件标签、decision case 等文字。设计要求快照包含节点、标签块、激活条和消息线的实际矩形。影响：候选曲线的碰撞检测可能穿过文字区域；现有静态证据未证明具体画面必然重叠。
3. **中｜跨环境/Domain 的伪代码锚点身份未参与匹配（待确认影响）**：`PseudoDiagramConnectors.tsx:108-114` 以 `data-group` 与 `matchIface(data-interface, iface)` 选第一个锚点；展开锚点实际还带有 `data-env`/`data-domain`（`interfaceExpandOverlay.ts:160-161`），但连接查找未比较这些身份字段。设计称 Interface 使用完整 interfaceTarget、展示名不作为身份。若同一宿主内存在组序号和接口名相同的跨环境/Domain 锚点，可能绑定到错误锚点；尚未发现该场景的真实输入/可复现画面，也未找到对应组件测试，保留为疑点。
4. **中｜严格右向外法线在候选不足时会退化**：`overlayRouter.ts` 先按 `fromDirection` 筛除方向不符的候选；筛选集合为空时改用完整候选集。设计要求左栏引线起始切线严格沿卡片右缘向外法线，且不得先向左回折。现有测试覆盖正常候选路径，没有证明候选退化情形仍满足该约束。影响：应确认这是边界容错还是设计契约冲突；不据此断言已发生可见回折。
5. **低｜无可行候选时的退化策略未写入设计**：路由器仍按碰撞数及长度给候选排序并返回最低分 path；未见“无可行走廊”策略在本设计中说明。影响：边界几何下输出可能仍穿过障碍，应确认允许退化绘制还是需要显式失败/诊断。

#### 文档、实现、类型、测试与边界核对

- Overlay 每次更新复用同一个 scene mapper 与宿主矩形；fit 仅在新场景最终内容上测量一次，resize 复用 viewBox。滚动/尺寸几何快照、监听清理、SVG overlay 节点复用及 Stage socket 绑定有静态实现/辅助测试证据；本次没有运行测试。
- `retainOverlayGeometry()` 的障碍种类联合允许 label，但快照生产路径当前只产生 node/wire/activation；设计还明确需要标签块。Interface 展开范围框不作为障碍符合容器不封死内部空间的约定。
- Documents 伪代码引线将已画 path 的采样加入本地 routeObstacles；Stage IO loop 没有相同处理，形成两类引线共用路由器但多线避让行为不等价。`localOnly`、候选采样、路径平滑/碰撞/长度评分有实现；边界候选退化行为需与设计的“严格”措辞核对。
- 现有测试分别覆盖路由几何、坐标 mapper、overlay 节点复用、Stage IO socket/端点语义；未见端到端实际绘制重叠检查、标签障碍避让、跨环境锚点匹配或滚动/分栏/内容变化后的视觉证据。不得将测试树/测试文件存在表述成已通过；本次未运行。
- 未发现因此可确认删除的重复或废弃实现。Stage IO 与 Documents 引线共享路由器，但前者没有逐线累计障碍；这属于实现闭环差异，不足以证明应合并/删除任何代码。

#### 后续待决事项

- Stage IO 曲线是否也必须逐条采样为障碍，并为同源同终点出口明确重叠规避策略。
- 标签类占位由哪个阶段生成，以及应覆盖哪些文字图元。
- 确认同宿主跨 Environment/Domain 是否可能出现重复 group/interface；若可见，查找是否必须使用 `data-env`/`data-domain` 完整身份。
- 确认方向筛选无候选与所有候选碰撞时应保持什么输出契约；本轮不修改实现、设计或测试。

### UI ENV → Diagram → `sequence-flow.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/sequence-flow.md`
- **职责与实现范围：** 接收服务端 FlowViewModel，在 UI 构造 FlowScene 并分层绘制当前 Control Flow，将环境/Domain/Interface 交互交给 Context；不承担动画、视口/Overlay 或 StageMap 状态转移。核对请求和接纳器、布局/渲染/身份索引、Context 直接接线、类型契约与已有测试。
- **结论：** 存在一般改进项（主要逻辑职责与实现一致，有低影响命名/诊断文字残留及验证覆盖缺口）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；Control Flow 源码、类型与所查测试无审查前差异。三处原有 Backend FileRules 差异与本案无直接调用关系、未触碰；未运行测试。

#### 发现与疑点

1. **低｜存活的串联入口仍使用弃用期 `present` 命名（已证实）**：`requestControlFlow.ts:8-26` 导出 `PresentResult` 和 `present()`，`FlowDiagram.tsx:5,161-163` 实际导入并调用它；Environment 说明 `_UI-ENV.md:29` 标明旧 Present UI 已弃用。该函数是当前工作台实际使用的 L3→L4 串联入口，不是废弃代码。影响：旧 UI 概念与现有服务函数名混淆，维护者可能误判其归属或状态；不影响运行行为。
2. **低｜缺失标签位置时的错误文案误称服务端坐标（已证实）**：`projectScene.ts:2,22` 调用 UI `messageLabelPlace.ts` 计算 `labelPlacement`；`calls.ts:200-201,227-228` 缺失该字段时抛出“消息缺少服务端标签坐标”。标签布局来源与文档“读取 UI 布局坐标”一致，但诊断文案将来源说反。`messagesLabel.test.mjs` 对应的是 UI 几何 helper。影响：排查缺失字段会错误引向 Backend。
3. **中｜验证边界中的跨项目方向和源码跳转缺少直接测试锚点（已证实为测试检索结果）**：文档 `sequence-flow.md:60` 列出跨项目消息方向和源码跳转验收场景。静态搜索 `UI ENV/test` 找到消息标签/跨 Environment hop、布局 pipeline 和 Interface 展开等测试，但未找到直接驱动 Control Flow 跨项目消息方向或源码跳转交互的自动化用例。现有证据不能证明这些场景行为错误，也不能以相关测试文件存在推断覆盖充分。影响：文档列出的验收场景缺少可定位的 UI 行为回归证据；是否纳入自动化测试计划待决定。
4. **低｜shared 的三项认领入口是 Diagram 几何实现的转发壳（已证实，非边界违规）**：`shared/palette.ts`、`shared/domainColors.ts`、`shared/environmentDisplay.ts` 分别 `export *` 转发到 Diagram geometry；`envLabelStyle.ts`、`diagramAnchors.ts` 才在 shared 目录内实现。Documents 通过 `@/shared/*` 消费（如 `EnvironmentPanel.tsx`、`PseudoDiagramConnectors.tsx`），未导入 Diagram 私有绘制模块。影响仅是实现落点不对称；现有结构符合共享消费边界，不构成重复或跨 Domain 私有导入问题。

#### 文档、实现、类型、测试与边界核对

- `acceptFlowProjection.ts:4-11` 验证 modelVersion=4、sequenceModel actors/rows、sequence executionTree 与 children，并返回原模型对象；Bridge 类型 `FlowViewModel` 与 Environment Types 说明相符。`acceptFlowProjection.test.mjs` 覆盖原样返回、旧版本和缺失主要结构拒绝；测试未运行。
- `FlowDiagram.tsx:117-121,177-198` 为请求建立 generation/AbortController；await 后检查取消与 generation，当前请求失败时清空旧 SVG、可见接口和端口顺序并显示 alert。其行为与文档取消/过期/失败边界一致。`requestControlFlow.ts:27-51` 只传阅读状态、消费服务端模型并生成 UI 场景，没有浏览器重新编译。
- `renderScene.ts:1-3,67-71` 由 participants/calls/ranges 分层绘制；`sceneIndex.ts` 一次登记 SVG elements/byKind 与 executionPaths。绘制身份由 scene element stamping 绑定逻辑标识，未见从数组顺序推断语义。现有 drawingIdentity、布局与消息标签测试分别覆盖身份、几何和标签位置。
- `ControlFlowPanel.tsx:28-43` 将选择/折叠/展开回调接给 Context；`useDiagramPortOrder()` 以 projectName 隔离局部端口顺序。`useContextController` 中 Domain focus 不触发 Flow 投影，事件选择由显式选择驱动；未见 Diagram 反向管理项目生命周期。
- StageMap 维护转移语义，Control Flow 维护所选流程的调用/消息推进，Documents 维护伪代码正文；标签/跳转语义、Interface membership 和动画/Overlay 的责任分离符合设计边界。未发现跨 Domain 私有导入、宽泛导出造成的违规、可确认重复或废弃的活实现。

#### 后续待决事项

- `present()` / `PresentResult` 的命名是否纳入未来维护范围；本轮确认其为活调用，不判作废弃实现。
- 是否要求为文档列出的跨项目消息方向与 Control Flow 源码跳转补充直接行为测试；本轮不新增或运行测试。

### UI ENV → Diagram → `stage-map.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/stage-map.md`
- **职责与实现范围：** 消费 Backend 按当前 Stage 目录编译的 StageMapTopology，以 ELK 计算几何并绘制 Stage、in/out 端口和转移；消费 Context 目录/导航状态与 Control Flow 端口顺序提示。包含父子目录、虚拟 entry、scope/in 根语义、稳定身份、右键源码揭示和 resize/展开行为。核对 Backend 拓扑生产、App Bridge、UI layout/render、Context 导航及现有布局测试。
- **结论：** 有阻塞性问题（scope/in 根类型生产链路未闭合；另有多个已证实的一般维护项和交互语义待决事项）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；StageMap 源码、Bridge 类型、Backend topology 及所查测试无审查前差异。三处原有 Backend FileRules 改动无关、未触碰；未运行测试。

#### 发现与疑点

1. **阻塞｜生产 StageMap topology 链路不能保留 scope/in kind（已证实）**：设计 `stage-map.md:50` 明确要求端口保留 `scope` 或 `in` kind。生产 `stageMapModel.ts:15` 调 `buildStageMapLayout(..., [], ..., payload.topology)`，将 blocks 固定为空数组；而 `stageMapLayout.ts:598` 的 `rootKind` 只从 blocks 中首个 input.kind 读取，缺失就默认 `"in"`。生产 `StageMapTopology`（`UI ENV/src/shared/bridge/Compiler/flow/types.ts:82-90`、`appBridge.ts:58-69`）只带 `stageIns: Record<string,string[]>` 和 ids/navigation，不包含 kind；Backend `stageTopology.cjs:109-117` 也只为输入端口 navigation 生成目标，不为 `stageIns` 提供根类型。因此生产 Update scope 根被标成 in，SVG 的 `data-root-kind` 丢失区别。测试 `stageMapModel.test.mjs:18,56-64` 通过测试 wrapper 注入 `ir.blocks` 后断言 scope，测试输入与生产调用不同，未守住此契约。影响：设计要求的阶段行为根/公开入口语义在产品拓扑数据链路未闭合。修复方向涉及 Backend topology wire 契约或撤回设计承诺，列待决，本轮不实施。
2. **高｜父 Stage 主卡片左键与单独展开入口的行为关系未明确闭合（待确认）**：文档 `stage-map.md:11,15-16` 既说父 Stage 有「▸ 子状态数量」展开入口，又说点击 Stage 打开其现有文档/Control Flow。markup 将主卡片渲染为 `.stage-map-node`，单独小控件带 `[data-open-stage]`（`StageMap.tsx:86-96`）；左键点击父卡片主体时 `StageMap.tsx:296-300` 也调用 `openStageChildren()`，不走 `pick()`；右键主卡片走源码揭示。若“点击 Stage”涵盖父卡片主体，这与文档不一致；若主体点击展开是有意行为，文档应区分主体与展开控件。缺少组件交互测试，保留为产品/文档语义待决。
3. **疑点/中｜出口的编译导航目标未传递，实际点击语义需决定**：`StageMapExit` 类型（`stageMapLayout.ts:52-60`）没有 navigation；StageMapTopology 的 navigation 只覆盖输入 id（`flow/types.ts:82-90`；Backend `stageTopology.cjs:109-116` 只生成 inputs navigation）。SVG 出口 markup 只有 `data-stage/data-event`（`StageMap.tsx:116-127`），左键 selector 不含 `.stage-map-exit`（`:286-288`），右键 selector 虽含它但 `targetFor()` 只按 `data-port-id` 查 `layout.ports`（`:273-274,308-318`），最终 Context `openStageDocument()` 在目标为空时回退 Stage 首 tab（`useContextController.ts:189-203`）。现行文档列出口展示，但其“端口使用完整编译 navigation”可按 scope/in 入口解读；“出口名是目标入口”（`stage-map.md:16`）也可能暗示出口应导航到目标入口。没有可据以确认的产品行为定义，需决定出口点击/右键应否导航到目标入口页签。
4. **高｜子目录页面隐藏虚拟 entry 及其边，但 ELK 仍布局这些图元**：`StageMap.tsx:133-143` 只在没有 parentStage 时绘制 entry；`StageMap.tsx:146-149` 在 framed 模式略去 `fromId === "__stage_map_entry__"` 的边。但 `stageMapLayout.ts:446-452,502-513` 仍将虚拟 entry 与其出边送进 ELK。文档 `stage-map.md:15` 无条件写当前目录显示 entry 节点/转移。影响：子目录版面可能留有未绘制 entry/边的空白，且视觉内容与布局模型不一致；是否应隐藏并裁剪输入拓扑需说明。
5. **中｜Control 端口重排后 ELK 折线中间点没有重算（已证实）**：`stageMapLayout.ts:541-554` 的 `enforceSideOrder()` 仅重排端口 y；输出 edge 后处理仅更新首尾端点（`:670-676`），保留 ELK 根据旧端口位置计算的中间 bendPoints。ControlOrder 改变几何时折线可能脱离真实端口或交叉；`stageMapModel.test.mjs` 未覆盖排序后折线端口连接组合。与 `geometry-stage-map.md` 的既有观察相同，本设计明确承诺 FIXED_ORDER 和按序排列，但不描述该几何后处理限制。
6. **中｜前后端 event 标签规范化规则不同，可能使 ControlPortOrder 排序不匹配（已证实规则差异，影响待确认）**：Backend `stageTopology.cjs:1-7` 以点号取末段并在重名时用完整 Domain.Interface 限定；前端 `stageMapLayout.ts:118-124` 的 `shortEvent()` 只移除 `/src/Projection/` 路径。匹配点为 `:421-433`。当标签为限定名时，前后端排序键未证明一致；简单名测试 `stageMapModel.test.mjs:88-101` 未覆盖这种输入。与 `geometry-stage-map.md` 的发现重复，本条归属在 StageMap 与 ControlPortOrder 对接边界，不作为两项独立故障。
7. **中｜ir 快照对象变化会重发拓扑请求及 ELK 布局**：`StageMap.tsx` 布局 effect 依赖含 `ir`（`:235` 附近），即使 stages/order/parent 不变，IR 引用更新也可重新发请求；旧图会保留到新布局完成。文档要求 resize/port 顺序等稳定条件不重跑布局，但没有声明一般 IR 快照替换的行为。记录为性能/失效边界改进项，不等同于已违反设计。
8. **低｜布局兼容摘要入口与一个几何 port-order helper 的调用状态**：`buildStageMapEdges()` 在本域源码中未见生产调用，`geometry-stage-map.md` 已把它定义为兼容摘要入口，仍由测试引用，不能判废弃。`stageRailGeometry.ts` 另有相似 `stageRailPortOrder` 包装但 UI 源码未见消费，可能是遗留；无充分证据确认删除。未发现其它重复 StageMap 实现。

#### 文档、实现、类型、测试与边界核对

- 缺失 topology 时 Backend `projectRequest.ts:21-23` 返回明确 422；前端 `stageMapModel.ts` 和 `stageMapLayout.ts` 均拒绝缺 topology，无浏览器 FlowIR fallback。请求仅发送项目名、viewKind、目录与顺序建议，UI 不上传权威 IR。
- Backend 只以输出契约匹配目标 stage input 生成转移；包含父子关系独立保留在 `stageParents`。null source 使用专用 `__stage_map_entry__` 身份；真实 `Start` Stage 的出边从其 output 发出。现有测试覆盖无推导线性关系、真实 Start、父子页、完整 Domain 身份、特殊对象键和 ControlOrder 不增删端口。
- 拓扑稳定 id 在 ELK 输入后通过 id map 回读；输入 navigation 从编译 topology 取得，展示标签不作为方法身份。端口数据模型未包含输出 navigation，见疑点 3。
- `ResizeObserver` 与窗口 resize 路径只调用 `fitSvgToHost`；layout 请求使用 generation/AbortController，卸载时清理监听器并断开 observer；展开动画检查 reduced-motion。未找到对应真实组件级交互/动画取消测试；本次未运行测试。
- 父 Stage 框在子目录页显示输入/输出摘要；父入口有 tabId，父出口 markup 缺 tabId 并会走 Context 默认页。需与疑点 3 一并确认输出端口目标语义。

#### 后续待决事项

- scope/in 的 kind 应加入 Backend topology/App Bridge 传输契约，还是撤回 `stage-map.md:50` 承诺；这是本案阻塞项，涉及公开 wire 契约与兼容规则。
- 父 Stage 卡片主体左键应选择文档还是展开子目录；确认后应使文档明确区分主体与「▸」入口。
- 出口点击/右键是否应定位其目标入口 Domain.Interface；父框出口应选择自身默认页还是具体页签。
- 子目录是否应显示图论 entry/相应边，或仅显示独立于父输入的直接子图；确认后决定是否保留被隐藏的布局占位。
- 确认限定 event 标签下前后端 ControlOrder 匹配语义、重排后 bendPoints 的几何修正责任；评估无关 IR 快照变化是否值得触发重新拓扑请求。
- `stageRailGeometry.ts` 相似 port-order helper 的归属需证据；本轮不删除或重构。

### UI ENV → Diagram → `view.md`

- **文档路径：** `_docs/_UI-ENV/Diagram/view.md`
- **职责与实现范围：** 纯链接索引，不认领源码、运行流程、类型或测试。核对四个相对链接解析、目标职责、Diagram 正式入口引用及仓内历史定位。
- **结论：** 存在一般改进项（链接有效；索引定位与重复入口需要统一）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；无实现代码归属，本案只读文档与引用。三处原有 Backend FileRules 差异未触碰；未运行测试。

#### 发现与待决

1. **中｜“Diagram 设计入口”身份与正式入口/历史页定位冲突（已证实）**：`view.md:1` 自称设计入口；`Diagram.md:52-57` 已列出同一组 Control Flow 三设计加独立 StageMap，Domain 主文件按 `document-format.md:42-51` 承担 Domain 整体职责。Backend `document-projection.md:25` 明确称历史 view.md 保留为链接页且不作源码 owner。影响：一个历史导航页标题可能被误读为新的正式设计入口。
2. **中｜导航索引重复（已证实）**：`view.md:3` 和 `Diagram.md:52-57` 链接相同的 `sequence-flow.md`、`flow-animation.md`、`overlay-routing.md`、`stage-map.md`。影响：维护者需要判断以哪处为首要索引；未发现链接错误。
3. **低｜同一索引在 Backend 记录中定性不一（已证实）**：`loadWorkspaceDocs.cjs:225-226` 注释称 view.md 是“图面权威索引”，而 `document-projection.md:25` 称其“历史 view.md”。两处实现行为同为保留链接页、不作为源码 owner；不影响当前投影行为，但正式文档定位未统一。
4. **低｜索引页使用自指措辞（已证实）**：`view.md:3` 写“此页仅提供链接”；`document-format.md:63` 建议避免“本文件描述/本文规定”等自指表述。影响仅在文档格式一致性。

#### 文档与边界核对

- 四个同目录相对链接均解析至现存文件：`sequence-flow.md`、`flow-animation.md`、`overlay-routing.md`、`stage-map.md`。目标标题/内容各自对应绘制交互、动画、视口/Overlay 与独立 StageMap。
- `_docs/_UI-ENV/_UI-ENV.md:38` 正式链接到 `Diagram/Diagram.md`；该 Domain 主文件已提供完整子设计目录。此 view.md 不认领实现、无执行路径或测试契约。
- 未发现本页产生跨 Domain 私有导入、宽泛导出或重复实现的问题；“重复”仅为导航入口重复，不据此建议删除目标设计。

#### 后续待决事项

- view.md 要作为可发现的权威索引，还是保留为历史链接页；需统一 `view.md` 标题、`document-projection.md` 与 `loadWorkspaceDocs.cjs` 注释的正式定位。本轮不修改任何设计文档或注释。

### UI ENV → Review → `annotation-surface.md`

- **文档路径：** `_docs/_UI-ENV/Review/annotation-surface.md`
- **职责与实现范围：** 长期读取 AnnotationSet/View、解析真实目标并由 Context 导航、显示暗/亮标签与 overlay、处理方案选择、卡片拖动与统一布局、目标/尺寸观察和滞回路由。核对 Review component/layout/types、Context 与 Backend target validation/selection 的直接关系和现有 UI 测试。
- **结论：** 存在一般改进项（主要路径与设计吻合，但规范化、状态类型和测试/订阅边界尚有不一致或未闭合项）。
- **审查人/日期：** Cursor Agent / 主 Agent 独立复核；2026-10-14。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；UI Review、Context 和 Backend annotation 源码/测试无审查前差异。三处既有 Backend FileRules 改动与本设计无直接调用关系、未触碰；未运行测试。

#### 发现与疑点

1. **中｜后端验证、Context 导航和 UI DOM 匹配的身份规范化规则并不一致（已证实）**：`AnnotationWorkspace.tsx:19-31,55-63` 对 Interface 去掉 interface/method 前缀及参数但不去掉 `·` 后缀、不转小写；Domain 严格大小写相等；InternalFile 比 basename 并去 `.md` 但不转小写。`Context/model.ts:60-70,82-97` 对 Interface 去 `·` 后缀与参数但未 lower-case；InternalFile 允许 doc id/title/path/basename。Backend `targetValidation.ts:12-14,47-61` 对 Domain/Interface/file key 会 lower-case，Interface 另去 Domain 前缀。设计 `annotation-surface.md:22-24` 要求导航解析与 DOM 目标匹配共用规范化规则。影响：可通过 Backend 校验并可被 Context 解析的大小写/`·` 形式目标，DOM 查询可能不命中，批注只保留不可用暗标签。此次不把 `domainAliases` 误判为 DOM 解析失败：geometry signature 与 snapshot 调用 `bestTarget()` 前均映射别名（`AnnotationWorkspace.tsx:152-156,208-214`）。
2. **疑点/中｜domainAliases 未用于 Resize/Intersection 目标观察注册**：`AnnotationWorkspace.tsx:181-190` 的 `observeKnownGeometry()` 对原始 `annotation.target` 调用 `targetCandidates()`；相对于上项的 signature/snapshot alias 映射（`:155,:213`），别名旧 Domain 不会作为当前 DOM Domain 被订阅 Resize/IntersectionObserver。MutationObserver 仍观察 root 的 childList 和有限属性，具体几何变更是否漏通知取决于 DOM 更新方式；未证明已有可见故障，保留为订阅边界疑点。初审“domainAliases 未用于 DOM 解析、overlay 永不挂载”的说法经主 Agent 复核撤回。
3. **中｜`revealRevision` 契约字段没有独立实现，语义落在 Context Focus revision 上（已证实）**：Review types `types.md:5-13` 描述 AnnotationViewState.revealRevision，`Review.md:44-46` 约定重复揭示仍递增；`AnnotationWorkspace.tsx:100-103,250-253` 只有 selectedId 并每次调用 onNavigate，`useContextController.ts:260-269` 对 Focus rev 增加。重复导航行为存在，但 Review 专属 revision 的权威字段未定义清楚。影响：消费者应依赖 Context Focus.rev 还是预期独立 Review 状态尚不明确。
4. **中｜routeCandidateId 的跨集合/项目生命周期需明确**：`AnnotationWorkspace.tsx:92` 用 component `useRef(Map)` 按 annotation id 保存候选；批注绘制时以该 id 读取/覆盖候选（`:322` 附近），项目或集合切换时没有显式清空该 map。若不同项目重用 annotation id，旧候选可能进入新几何的 hysteresis 比较。代码生命周期可证实，实际可见跳变未复现，属维护风险；设计说候选只稳定动画帧且不进入持久化集合，但未明确切项目重置。
5. **中｜Geometry 观察器属性过滤不含目标身份属性（已证实的覆盖/订阅边界）**：`AnnotationWorkspace.tsx:191-193` 的 attributeFilter 限定 class/style/data-collapsed/data-interface-expand，没有 `data-step-id` 或 `data-flow-element-id`。若现存元素只改这些身份属性，MutationObserver 不会直接因该属性变化失效；childList 仍可捕获节点替换。影响：属性原位改目标身份时可能延后重解析；设计未列出应监听的完整属性集合，未证明真实产品场景发生。
6. **中｜Review 测试树未给 Review Domain 归属，组件生命周期闭环缺直接测试**：`_docs/test/_UI-ENV.md` 当前只列 Layout 与 Diagram；现有 `UI ENV/test/features/review/layout.test.mjs` 覆盖布局/边界/端点算法，UI Contract 测试覆盖 DTO，但未找到 Review 组件测试覆盖 Start 非阻塞、poll 迟到响应、Observer/Timer/rAF 清理、稳定几何停止观察、多卡片共享单次几何快照、方案写回失败/竞态等设计承诺。影响：自动化测试归属与该单元尚未在测试树闭合，且组件生命周期证据不足；没有运行测试。
7. **中｜`AnnotationCardLayout.height` 与端点类型文档的描述精度需确认**：`Review/types.md:25-50` 将 height 记作避碰高度，并以函数 `annotationEdgeEndpoints` 的实际返回说明 EdgeAnchor/AnnotationEdgeEndpoints；实现 `annotationLayout.ts` 按实际卡片尺寸布局并以内联返回结构给出 point/normal，测试 `layout.test.mjs:40-47,85-105` 锁定实测高度与圆角法线。结构能对上，但 types 没有导出的 `AnnotationEdgeEndpoints` 具名 TS 类型；“避碰高度”是否明确指真实卡片高度、类型名称是文档结构约定还是 TS 类型引用，应统一说明，不据此判运行错误。
8. **低｜跨项目/集合更换时 route candidate map 是否需重置未写明**：见第 4 项。当前 `selectionGeneration` 有 set/project 生命周期管理，但 `routeCandidates` ref 不随之清空；需要明确 Annotation id 是否跨项目唯一或候选只对当前 set 有效。
9. **低｜方案写回网络失败无组件级状态反馈测试**：`chooseSolution()` 以 generation 忽略过期响应，只有 `response.ok && body.set` 才替换当前集合（`AnnotationWorkspace.tsx:255-266`），因此非成功 HTTP 响应保留原集合，符合设计；网络异常无 catch，现有 tests 未覆盖此路径。影响是失败时 UI 是否需提示/如何避免未处理 rejection 未在设计说明。

#### 文档、实现、类型、测试与边界核对

- 项目轮询 useEffect 发起首次 fetch 后即返回，并以 disposed 守卫阻止卸载/换项目后的迟到结果；定时器 cleanup。几何 effect 使用 Mutation/Resize/IntersectionObserver 汇总到 rAF，达到连续稳定帧后停止，cleanup 取消 frame 并断开 observer。未运行测试。
- target `flowElementId`/`stepId` 优先从绘制或文档节点身份解析；完整环境/Domain/InternalFile/Interface 规则不同实现之间有第 1 项差异。当前没有 target 时不渲染 overlay，批注集合与暗标签仍在。
- 多卡片先统一计算 snapshot，再按顺序布局；卡片尺寸测量回填对应 id；边端点由圆角矩形交点/法向生成，调用共享 Diagram `routeOverlayCurvePlan()` 并传 maxDetour/hysteresis；布局单测覆盖边界、手动卡片优先、真实尺寸和圆角端点，Overlay router 单测覆盖候选滞回。未发现算法职责被 Review 与 Diagram 重复认领。
- debug 单选/反选由 Backend `selectAnnotationSolution()` 原子更新 selection，UI 用请求 generation latest-wins；描述注释不提供方案选择。CSS 按 annotation kind 区分颜色，severity 类不决定颜色。跨 Domain 只消费 Context `onNavigate`；未发现 Review 导入 Diagram 私有布局或 Backend 私有模块，也无足够证据判废弃。
- 本案同一初始 Cursor 结果指出 domainAliases DOM 失败，主 Agent 复核后撤回：`bestTarget()` 的实际解析调用已应用 alias；仅观察器注册调用未映射，按疑点记录。Cursor 两次补充请求均因 Bridge `CURSOR_INPUT_FAILED` / `Prompt was not focused (INPUT_CHANGED)` 未提交，本条更正由主 Agent 按代码证据独立作出。

#### 后续待决事项

- 是否统一 Context/Review/Backend 三处 Environment、Domain、Interface、InternalFile 规范化的语义规则；这些实现分布在不同 Environment，统一方式涉及模块边界。
- `revealRevision` 是否等同于 WorkspaceFocus.rev，还是 Review 要有单独状态字段。
- annotation id 是否跨项目唯一；若不是，routeCandidateId 应在集合/项目切换时清空。
- 确认需要监听的身份属性集合与 alias 目标观察器订阅行为；是否为 Review 单元补齐测试树和组件生命周期/失败路径测试。本轮不新增或运行测试。
- Agent 提供的 InternalFile 是否可用 title/path 形式，决定 DOM basename 解析与 Context 宽松导航是否会分叉。

### UI ENV → Review → `notification-surface.md`

- **文档路径：** `_docs/_UI-ENV/Review/notification-surface.md`
- **职责与实现范围：** Review 浮动汇总表面的概览、错误/警告、测试和类型页签，展开折叠、拖动、尺寸调整与类型揭示；核对 Review 通知与类型组件、Context 生命周期挂载契约、Documents 直接调用点、CSS 和现有 UI 测试。
- **结论：** 存在一般改进项（主要通知与类型行为和设计一致；文档描述有矛盾、Context↔Review 挂载契约未在实现中闭合，并确认有旧 CSS 选择器遗留）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。Cursor Bridge case `9b45d34b-9f0b-4fd9-873d-b219381b87df`。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；审查依据为当前工作区。三处原有 Backend FileRules 改动仍在且未触碰；本审查未运行测试。

#### 发现与疑点

1. **中｜通知标题栏/独立收起按钮的设计文本自相矛盾（已证实）**：`notification-surface.md:26-28` 写标题提供显式展开/收起按钮，按钮不触发标题拖动；`:38-44` 又规定窗口没有独立通知标题栏，收起按钮保留在页签栏，页签本身负责拖动和短点击切换。实现 `ReviewNotifications.tsx:41-49` 只渲染页签并在点击时切换展开状态，没有独立标题栏/按钮。影响：单独阅读第 26-28 行会误解产品行为；文档应统一描述。
2. **中｜Review 生命周期挂载契约与当前实现不一致（跨边界待决）**：通知设计 `notification-surface.md:15` 和 Context 设计 `project-context.md:57` 描述 `ReviewHostReady -> renderReview()`；UI ENV/src 未搜索到 `ReviewHostReady`、`renderReview` 或 `hostReady`，当前由 `FlowWorkbench.tsx:48-52` 直接组合挂载 `ReviewWorkspace`。影响：Context↔Review 宿主就绪事件契约在文档中有描述、在源码挂载路径中无实现。应由边界负责人确认是修正文档还是补齐实现，本审查不代为决定。
3. **低｜确认的旧通知样式选择器未被 TSX 使用（已证实）**：`notifications.css:74-77,83-84,97` 中 `.workspace-diagnostics-drag`、`.workspace-notice-target`、`.workspace-diagnostics-toggle` 在 UI ENV/src 的 TSX 搜索无对应引用，与早期独立标题栏、跳转链接的界面形式相符。`ReviewNotifications.tsx:40` 按当前页签动态生成 `workspace-diagnostics-${activeKind}`，因此 `.workspace-diagnostics-overview`（CSS `:86,90`）和 `.workspace-diagnostics-tests`（`:86`）均会命中，属于有效样式，不列为废弃。影响：仅前三类旧选择器增加无效样式维护负担；确认状态仅记录，不在本审查中删除。主 Agent 复核纠正了 Cursor 将 `.workspace-diagnostics-overview` 判为未使用的子结论。

#### 文档、实现、类型、测试与边界核对

- `ReviewNotifications.tsx:40-57` 实现五个浮动页签、诊断计数、当前页签折叠/其他页签展开、4px 拖动阈值、指针取消清理、尺寸约束与保留尺寸；与 `notification-surface.md:32,38,44` 的相应行为一致。
- 类型揭示由 Documents `TypeHover.tsx:227` 派发 `workspace-type-reveal`；Review `ReviewNotifications.tsx:15-22` 只接受当前快照中存在的 Environment/type；`ProjectTypes.tsx:10-16` 依据 Environment 和类型名称展开、滚动定位，Environment 点击通过 `onDocsFocus` 更新 Focus。重复类型名按引用 Environment 定位，与设计 `:44-46` 一致。
- Documents 的 `ProjectOverviewCard`、`TestsTree`、`TypeRichText`、`TypeDefinitionContent` 跨 Domain 复用在设计 `:32-44` 中有明确授权；未发现违反私有边界的导入。
- UI ENV/test 未找到 `ReviewNotifications`、`ProjectTypes` 或通知/类型揭示对应测试；现有 `features/review/layout.test.mjs` 覆盖批注布局算法，不覆盖本设计的交互。展开折叠、拖动、尺寸、类型揭示与未定义/重复名称场景缺少直接测试归属。仅静态检查，未运行测试，不声称测试通过。

#### 后续待决事项

- 确认 Context→Review 的 `ReviewHostReady -> renderReview()` 是否仍为有效生命周期契约；若是，说明对应实现入口，否则协调修正文档。
- 统一通知标题栏与独立收起按钮的描述，以页签栏行为为准或明确设计调整。
- 评估是否清理已确认无 TSX 引用的旧通知 CSS 选择器；本审查不执行删除。
- 是否为 Review 通知/类型表面补充组件交互与类型揭示失败路径测试，归属待测试规划阶段处理；本轮不新增或运行测试。

### Agent ENV → Agent → `plan-iteration.md`

- **文档路径：** `_docs/_Agent-ENV/Agent/plan-iteration.md`
- **职责与实现范围：** 一次 `Plan()` 完成一个内部设计单元的文档先行规划迭代，调用 MCP Backend Validate，并依据结果返回 `revise` 或 `ready` Plan；Agent Environment 无运行时 `src/`，行为由 `Agent/skills/document-first-change/SKILL.md` 承担。核对 Agent Domain、Types、Skill、MCP Gateway/Workspace 契约与测试、相邻 Build 设计的交接。
- **结论：** 存在一般改进项（流程、接口和主要实现关系一致；通知快照措辞及 Plan diagnostics 通过态定义存在已证实文档矛盾）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。Cursor Bridge case `1a7e0b33-ee9f-4766-9e4b-6144475e8075`；初始回复截断后于同一 case 补全。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；三处原有 Backend FileRules 差异保持未改。当前工作区审查；未运行测试或构建。

#### 发现与疑点

1. **中｜通知刷新被正文误写成直接发送 ProjectSnapshot（已证实）**：`plan-iteration.md:25` 写 Backend 将新 `ProjectSnapshot` 发送给 UI，Agent Domain `Agent.md:28` 有同类描述；但本设计伪代码 `plan-iteration.md:40` 与 `Agent.md:37` 描述为发布刷新通知、UI 再请求。实际 `mcpValidateTool.ts:34-35` 仅在校验通过时发布更新并返回 `{iterationId, ok, diagnostics}`；`projectUpdatesRoute.ts:12-14` 的 SSE 载荷只有 `{project}`；UI `useContextController.ts:146-153` 收到通知后重新请求快照。影响：正文会使读者误以为 Gateway 推送 ProjectSnapshot，和已声明的 Backend/MCP 契约相反；正文应按通知及重取语义对齐。
2. **中｜Plan 通过态 diagnostics 与实际 ValidationResult 语义冲突（已证实，待决 Type 契约）**：Agent `types.md:11` 规定 Plan 的 diagnostics 在通过时为空；同文件 `:26` 将 ValidationResult diagnostics 定义为 errors 与 warnings。`mcpValidateTool.ts:35` 将两者合并返回，`compileProject.ts:31` 的 `ok` 仅依赖无 errors，因此通过时仍可有 warnings；现有 `validateWorkspaceDocs.test.mjs:54-60` 明确断言 `ok=true` 且 warnings 非空。影响：ready Plan 是否允许带有非空 warning diagnostics 尚未在 Plan Type 中表达。该问题涉及数据契约语义，需由设计负责人决定是放宽 Plan Type 说明还是采用其他约定；审查不自行决定。
3. **低｜Agent 正式设计点名 Backend 内部机制名（疑点）**：`plan-iteration.md:21` 将 `validatePlanIR` 写入 Agent 对 Backend 检测步骤的说明；实际机制归属 Compiler，见 Backend Compiler 正式文档与 `compileFlow.cjs:25`。当前这是描述流程的文档引用，不是 Agent 跨域调用私有实现的证据；若内部名称调整，Agent 文案可能过时。是否保留此层级的实现细节可在文档维护时评估。

#### 文档、实现、类型、测试与边界核对

- `Plan() → {{Plan}}`、`ValidationRequest` 出向/MCP `ValidationResult` 回程与 Environment 接口、`types.md`、`document-first-change/SKILL.md` 的一次调用一轮、修改文档后校验的流程吻合。Backend 的 `serveValidate()` 经 Workspace `validateProject()` 组装回程；只在 `ok` 时发 project-update。ready Plan 交给相邻 `build-from-plan.md`，Build 只消费 `status=ready` Plan 与正式文档，边界清晰。
- `validatePlanIR` 由 Compiler 流程执行；Agent 文档对 Backend 流程的描述不构成直接调用 Compiler 私有实现。未发现本设计自身引用跨 Domain 私有实现、过宽导出或可确认的重复/废弃代码。Agent ENV 没有项目运行时 `src/`，正式行为在 Skill 中，无 Agent 自有自动化测试。
- 相关 Backend 静态测试可证明控制脊调用/回程、MCP 注册及 project-update 通知形状；`validateWorkspaceDocs.test.mjs:54-60` 证明 ok 与 warning 可以并存。它们不能验证 Agent Skill 实际执行、跨多次 Plan Invocation 的循环、revise diagnostics 的会话传递或 ready 时文档版本冻结；这些属于真实 Agent 工作流验收。本轮只静态查看测试，未运行测试或构建。

#### 后续待决事项

- `Plan.diagnostics` 在 `ready` 时是否允许包含 warnings；若允许，应统一 Plan Type 与调用方语义。
- 将 `plan-iteration.md:25`、`Agent.md:28` 的“发送 ProjectSnapshot”改为“发布 project-update，UI 随后请求快照”的契约表述，与现有 Gateway/伪代码一致。
- 是否保留 `validatePlanIR` 这类 Backend 内部机制名作为 Agent 文档细节；当前列为低优先疑点。

### Agent ENV → Agent → `build-from-plan.md`

- **文档路径：** `_docs/_Agent-ENV/Agent/build-from-plan.md`
- **职责与实现范围：** `Build() → {{BuildResult}}` 读取 `status=ready` Plan 与正式设计，在单个 Environment/Domain 内部设计单元范围内完成源码、Type、测试及验收，并在发现文档缺口时转回 Plan；实际工作流由 `Agent/skills/document-first-change/SKILL.md` 承担。核对 Agent Domain、BuildResult/Plan Type、相邻 Plan 设计、Skill 与现有测试资产。
- **结论：** 存在一般改进项（ready 门禁、replan 路径、类型状态与 BuildResult 基本闭合；伪代码、Domain 边界说明及冻结文档版本语义仍有缺口）。
- **审查人/日期：** Cursor Agent（GPT-5.6 Luna）/ 主 Agent 独立复核；2026-10-14。Cursor Bridge case `f6211ee1-1ecf-40ab-88bd-73f678adb65a`。
- **审查代码状态：** 分支 `alpha-1.0.001-app-bridge`、HEAD `a5bf47b4960f9b0f7d5a86db7f27f0f02236c1ca`；三处原有 Backend FileRules 差异保持未改。Agent ENV 无运行时代码；当前工作区静态审查，未运行测试或构建。

#### 发现与疑点

1. **中｜伪代码未表达正文要求的 ready 门禁与 replan 分支（已证实）**：`build-from-plan.md:11-16` 规定只有 `status=ready` 可以 Build，文档出现缺口或新决定时须停止并回到 Plan；但伪代码 `:26-30` 只有读取、修改、验收和返回的一条路径，未表现门禁判定及 `BuildResult.status=replan` 路径（类型 `types.md:32`）。影响：单读伪代码无法看出文档强调的停止和重新规划决策点；与已用分支表达 revise/ready 的 `plan-iteration.md:34-41` 不一致。
2. **中｜Domain 主文档的文件系统职责只写文档修改，未覆盖 Build 的源码写入范围（已证实，待决表述）**：`Agent.md:15` 写 Agent 通过文件系统修改项目文档；本设计 `build-from-plan.md:7-21` 与 Skill `SKILL.md:42-47` 同时要求 Build 修改源码、Type、测试和必要映射。影响：单读 Domain 边界会低估 Build 的写入职责；需在 Domain 文档层协调补充范围，本审查不自行改写。
3. **低｜Build 所需冻结文档版本没有 Plan Type 字段承载（跨设计已证实）**：Build `build-from-plan.md:6,27-28` 要求读取“已通过 Validate 的 Plan 与对应正式文档”；Plan `plan-iteration.md:39` 要求 ready 时固定通过的文档版本；但 `types.md:7-11` 的 Plan 字段不含版本或快照身份。影响：Plan 数据本身无法标识 Build 应读取哪一版文档。该缺口归属 Plan Type/交接契约，本条记录 Build 的依赖，不将其重复判为本单故障。
4. **疑点｜伪代码归属 Skill 与通用格式规则的文件认领措辞存在张力**：`build-from-plan.md:5,26-30` 声明实现载体为 `document-first-change` Skill；`document-format.md:69` 要求伪代码步骤行尾文件名由当前设计以“实现文件”认领。Agent 设计用 `: SKILL.md` 标注行为步骤，但没有源码“实现文件”列表。Agent ENV 中另一 Plan 设计也使用同种形式，且格式规则允许“实现 Skill”；未发现行为问题，疑点是格式规则是否应明确涵盖 Skill 载体。

#### 文档、实现、类型、测试与边界核对

- Interface `Build() → {{BuildResult}}` 与 `_Agent-ENV.md:46-47` 一致；`BuildResult.status` 的 `complete | failed | replan` 与正文完成/失败/重新规划结果对应，`evidence` 与文档检测、自动测试、真实页面证据相符，见 `types.md:30-33` 与 `build-from-plan.md:18-21`。
- `ready` 门禁与 `Agent.md:25-27`、`plan-iteration.md:23-25`、Skill `SKILL.md:41-47` 一致；文档缺口返回 Plan 后重新设计、Validate、ready 的职责交接闭合。工作单位与跨 Domain 公开 Interface/私有边界要求符合 Skill `SKILL.md:20-26,42-47`，未发现私有实现导入、过宽导出或可确认的重复/废弃实现。
- Agent ENV 没有运行时 `src/` 或 Agent 自有自动化测试。现有 Backend 静态测试可证明 MCP 注册、Validate 回程与刷新通知结构；不能证明真实 Agent Build 是否严格读取 ready Plan、依文档修改、运行验证、满足停止/replan 条件或返回正确 BuildResult。它们属于真实 Agent 工作流验收；本轮未运行测试或构建。

#### 后续待决事项

- 伪代码是否应增加 ready 门禁和 `replan` 返回分支，以对齐正文及 BuildResult。
- `Agent.md:15` 是否明确涵盖 Build 对源码、Type、测试和映射文件的修改职责。
- Plan 是否应携带冻结文档版本/快照身份，支撑 Build 对“对应正式文档”的读取；此项与 `plan-iteration.md` 交接相关。
- 格式规则是否应明确允许 Agent 设计以实现 Skill 作为伪代码步骤归属载体。

## 审查结束状态

- 基线清单 41 份，已完成并经主 Agent 复核 41 份，未审查 0 份。
- 未运行测试或构建；未实施重构，未修改正式设计、源码、类型、测试或协议；未提交或推送。仓库中本计划的唯一产物是本报告。
- 待决事项均保留在对应设计条目，没有擅自改变产品行为、公开契约、协议、兼容义务或职责边界；主要待决包含 Diagram topology/wire 语义、Review 生命周期挂载、Plan diagnostics/冻结文档版本、Agent Domain 写入范围，以及 Build 伪代码 replan 分支。
