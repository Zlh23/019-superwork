# 编译器兼容出口

实现文件：`Backend ENV/src/Compiler/flow.cjs`

flow.cjs 将 CommonJS 与全局 Flow 兼容入口转交 Compiler 的内部模块索引，不实现解析、校验或流程投影。

## 入口签名与加载条件

- **CommonJS 分支**：存在 `module.exports` 时，`module.exports` 被赋值为 `require("./flow/internal/index.cjs")` 的返回对象；导出键与内部索引逐一相同（L2 `extractFlow`/`parseFlow`/`validatePlanIR`、resolve/CallStructure/sequenceOps/sequenceModel、L3 `emitGraph`、测试兼容 `compileFlow`、collapse 投影、shared 工具与 judge 帮助函数）。仓内消费均为该分支。
- **UMD 全局分支**：无 CommonJS 时把同一 API 赋到 `root.Flow`（`root` 为 `globalThis` 或 `this`）。该分支是**当前行为**，不是已确认的对外承诺：仓内未发现 `globalThis.Flow`/`window.Flow`/`global.Flow` 消费者，也没有已运行的浏览器加载验证。
- **加载条件限制**：UMD 外壳无论走哪个分支都会调用 factory，factory 内固定使用 CommonJS `require()` 加载内部索引。因此该文件按未打包脚本直接在浏览器加载时需要外部 require 提供者；当前仅按 Node CommonJS 源模块运行验证。
- **导出面锁定**：现有导出键与行为保持不变；任何收窄或删除须先由主 Agent确认兼容义务，不得以“仓内没有引用”作为删除证据。

## 归属边界

公开导出与框架位置不构成新的公开 Interface。内部算法的设计与源码认领保持独立，Domain 主文件仅链接内部设计。

## 重构目标与实现迁移

该设计承担：组织 Compiler 兼容出口、CJS/TS 桥接与正式跨域门面的关系，限定导出及加载环境的兼容承诺。

### 目标契约

对外 API、内部测试/兼容入口、TS 桥接和 UMD 的范围分别列清；核对仓内包导出、脚本和文档引用，并将仓外承诺作为主 Agent 待确认项。只有兼容义务确认后才收窄导出或删除 UMD 分支。

### 审查基线与实现差距

正式 Workspace 门面和 `flow.cjs` 兼容入口已区分；`flow.cjs` 还提供 CommonJS 与 `root.Flow` UMD 分支，仓内只发现 CommonJS 消费，未证明仓外兼容义务或全局执行环境契约。

上述为 2026-10-14 本轮正式文档更新前的审查基线；部分文档措辞已在本轮修正，源码机制尚按各设计迁移。这些静态证据，不代表相关场景已经通过执行验证。现有实现载体和源码认领保持有效，目标尚未落实的部分由本设计的实现任务完成；不得把文档更新视为实现完成。

### 依赖与责任

本卡不自行决定是否破坏外部消费者；不以“仓内没有引用”作为删除证据。

主 Agent负责所属 Domain 的职责、公开 Interface、类型边界与跨设计接线；Cursor Agent负责该内部设计的完整文档、实现、相关类型、测试和唯一认领闭环。相邻设计的私有实现不属于当前任务。

### 交付依据

所有受支持入口的签名、环境条件和错误/返回类型可定位；新增测试覆盖保留的入口；任何删除都有兼容确认。运行 Compiler facade tests 和 Backend typecheck。

一次只交付该内部设计，记录实际变更、命令/退出码与证据；主 Agent独立复核后才认定完成。未运行的场景保持未验证。

## C-03 交付记录（2026-10-14）

- 文档更新：新增“入口签名与加载条件”，显式列出 CommonJS 分支（转交 `flow/internal/index.cjs` 全量导出）与 UMD 全局分支（无 CommonJS 时赋值 `root.Flow`）的当前行为与加载条件；明确 UMD 分支为当前行为而非已确认对外承诺，并记录 factory 固定使用 `require()` 的浏览器加载限制。仓内证据与仓外未知承诺分开表述：仓内消费仅见 CommonJS `require()`（Backend 测试、UI 测试 fromGraph/pipeline/stageMapModel、`flow/parse.ts`/`flow/emit.ts` TS 桥接、`validateWorkspaceDocs.test.mjs` 归属用例）；未发现包导出或文档化的仓外消费者，仓外兼容义务仍为主 Agent待确认项。
- 实现：`Backend ENV/src/Compiler/flow.cjs` 源码零改动（CJS 与 UMD 分支、导出键与行为均保持现状）；未改 `flow/internal/index.cjs`、`compileFlow.cjs`、`flow/parse.ts`、`flow/types.ts` 与私有实现/测试 owner。
- 新增直接测试：`Backend ENV/test/lib/flow/compilerEntry.test.mjs`（本设计唯一新增测试 owner）——① CommonJS 分支导出与内部索引逐键一致；② 无 CommonJS 的隔离 VM 沙箱中 UMD 分支把同一 API 赋到 root.Flow；③ 当前导出面锁定断言（收窄或删除须先经主 Agent确认）。该测试刻画现有行为，不授权改变入口或发布新对外契约。
- Cursor 实际运行命令：无（未运行测试、typecheck、diff 检查或自检）。
