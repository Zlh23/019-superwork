# Prepare Source Ownership

实现 Interface：`prepareSourceOwnership() → {{SourceOwnershipContext}}`

实现文件：`Backend ENV/src/FileRules/public.cjs`、`Backend ENV/src/FileRules/sourceOwnership.cjs`

Workspace calls this public FileRules operation after ProjectDocuments has produced the environment/domain model. Its call input uses the `SourceOwnershipInput` shape. FileRules applies the unique source ownership and directory rules, records resolved source paths and line counts onto the model as currently required by the project response, and returns an opaque context for the same request's later `validateDocumentRules()` call.

The context is owned by FileRules. Workspace must pass it through without inspecting it; raw source indexes, canonical path maps, claim records and filesystem traversal stay private. This interface does not expose `sourceOwnership.cjs` or grant callers the ability to author ownership records.

真实调用链是 public.cjs facade → validateDocumentRules.cjs 的 prepareSourceOwnership() 包装 → sourceOwnership.cjs 的 buildSourceOwnershipIndex()。facade 解构 projectDir/environments/options 后调用包装，包装直接委托索引构建器；validateDocumentRules.cjs 由 documentation-contract.md 认领，故本设计的机械认领行只列 facade 与 index，包装层在此文字映射中说明。

`projectDir` is the real project root. `environments` is the current `ProjectDocumentModel.environments` array. `options.enforceDomainLayout` controls whether declared Domain directory membership is checked; Workspace's production workflow sets it to `true`. The returned object is request-local and must not be persisted.

## 伪代码

```pseudo
prepareSourceOwnership() → {{SourceOwnershipContext}}
  $ 展开并校验源码 owner 声明、Environment/Domain 路径与唯一认领 : sourceOwnership.cjs
  $ 回填解析后的文件路径及真实行数 : sourceOwnership.cjs
  $ 返回供同次 FileRules.validateDocumentRules() 消费的不透明上下文 : public.cjs
```

## 重构目标与实现迁移

该设计承担：建立请求内源码归属索引，展开精确/glob 认领、路径与真实行数，向 Workspace 提供可透传的 ownership context。

### 目标契约

按最终 Domain 目录重算源码所有权，准确写出 public facade→wrapper→index 的真实调用链；修正空循环断言，使测试实际经过生产准备路径；为三个错误分支加直接负例。opaque context 暂保持现有公开行为，在类型/设计中明确只能请求内透传且不序列化，不在本卡擅自引入运行时隔离机制。

### 审查基线与实现差距

`_docs/__Internal-Design-Review.md` 的本设计记录确认：设计实现清单漏列 `validateDocumentRules.cjs` 的 `prepareSourceOwnership()` 包装；`validateWorkspaceDocs.test.mjs:136-190` 在未运行 `prepareWorkspaceModel()` 时遍历空的 `resolvedImplementationFiles/Stats`；非法路径、缺失认领文件、`src/` 下测试文件三个硬错误分支没有直接负例。`SourceOwnershipContext` 以含内部索引的对象字面返回，目前依赖 Workspace 不检查/序列化的约定。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

依赖 主 Agent 的 Domain 设计 确认的新 UI Domain 名称；Layout/Gateway 文件继续按现行内部设计认领。不得重置或覆盖审查前工作区的 FileRules 文件。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

测试断言真实非空的归属路径/行数，三个错误场景各自能失败；设计列出 wrapper；FileRules facade 仍是生产跨域入口。运行 FileRules 相关测试和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## 计划文件与存在文件的区分

保留全部声明的实现路径。路径合法但文件尚未创建时，认领有效、实施状态 pending；只有已存在文件才进入实际读取、真实行数与 canonical filesystem index。缺文件不得在展示模型中消失，也不得用 lineCount=0 冒充零行文件；未知行数为空。

现有 sourceOwnership.cjs 仍输出缺文件 error，且 resolvedImplementationFiles/Stats 只含匹配到的文件；这是当前实现与 pending 展示目标的差距。后续由此设计提供声明路径/展开结果/存在状态，ProjectDocuments 投影，UI 显示。缺文件 error 现在保留，不因允许计划认领而伪装校验通过。

glob 没有匹配时保留待展开模式；它不是已知数量的文件，不能假造文件数或逐文件行数。计划路径的唯一认领检查仍须进行。

## 归属与变更意图分离

源码索引保留当前归属和计划目标归属，变化动作由内部设计的源码变更计划提供。未来应校验重复 id、合法动作/状态、move 的源/目标完整路径、目标设计与 owner 关系、冲突及依赖；不能把状态 completed 作为跳过实际存在性核对的依据。

create pending 的目标可以尚未存在；delete pending 的源可以仍存在；move pending 的源应保留现状，目标可不存在。规划标记不是额外 owner：来源设计的移动记录不让其认领目标 Domain 的文件，目标设计的计划认领也不抢占旧路径。当前扫描器未解析 source-changes，后续实现须独立验证实际磁盘差异。

## 本轮两项能力的实际实现

已实现 pending 源码认领与动态文件计划的读取/校验/呈现，不执行项目整体重构，也不实际移动/删除已登记脚本。sourceClaims 保留 path、existing/pending、file/pattern 和真实行数或 null；sourceChanges 保留动作、执行状态、源/目标与原因，解析错误仍可读。界面按 pending 使用虚线，动作与状态分别展示。

缺文件诊断仍在 errors，Validate 仍如实失败；只有后端按已登记 pending 认领精确匹配的 pendingSourceErrors 不阻断文档规划期间的 Control Flow/StageMap 查看，其余错误继续阻断。实际文件/归属冲突仍是错误；没有创建占位文件来消除诊断。

## 交付记录（F-01，本 case 实际执行）

本轮只交付本内部设计，未触碰 F-02/F-03 机制、公开协议或其他设计。改动路径：

- `_docs/_Backend-ENV/FileRules/source-ownership.md`：补齐 facade→wrapper→index 的真实调用链文字映射（机械认领行仍只列 facade 与 index，wrapper 由 `documentation-contract.md` 认领，故用文字说明）；区分历史审查基线与现状。
- `Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs`：保留全部 B-02/F-04/F-03 覆盖，新增三个 F-01 直接负例（非法实现路径、缺失精确认领文件并断言 pending/null 行数、src 下测试文件），每个单独触发相应规则。
- `_docs/_Backend-ENV/types.md`：`SourceOwnershipInput`/`SourceOwnershipContext` 已与确认契约一致，本轮无需改动。

实际命令与结果：

- `node --test "Backend ENV/test/lib/_docs/validateWorkspaceDocs.test.mjs"`：51/51 通过（48 基线 + 3 新增）。
- `npm --prefix "Backend ENV" test`：209/209 通过（F-03 后基线 206 + 3 新增）。
- `npm --prefix "Backend ENV" run typecheck`：通过。
- `git diff --check`：干净。

未改 execution register 完成状态；主 Agent独立验收。
