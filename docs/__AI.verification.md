# Alpha 1.1 runtime verification

This plan records the scenarios already accepted in the Alpha 1.1 cleanup plan. It adds no product behavior. Run against the repository README startup commands and the real project `010-my-ai-workspace`.

## Test API.Read.01 — Read-only project endpoints

Action: Start Backend and UI; request the project catalog and the current project snapshot through the documented GET endpoints.
Expected: Only `/api/projects` and `/api/project` serve the read-only contract; the selected project returns the Alpha 1.1 six-entity snapshot and diagnostics without a protocol or body write path.
Evidence Mode: backend

Observed: Against the running README Backend, GET `/api/projects` and GET `/api/project?name=010-my-ai-workspace` returned 200. The current snapshot reported `Alpha 1.1`, two Environments, seven Domains, zero errors and zero warnings. A traversal name returned 400, a missing project returned 404, and POST `/api/projects` returned 405. The Backend HTTP suite also passed its 422, cancellation and shutdown cases.
Evidence: [HTTP response evidence](./_AI-verification/api-read-01.json)
Judgment: PASS

## Test UI.Project.01 — Open and refresh a project

Action: Open the workbench with `?project=010-my-ai-workspace`, wait for its snapshot, then use Refresh and reload the page.
Expected: The project remains selected, document problems remain visible when present, and the page returns to the same valid reading position without showing another project's Focus.
Evidence Mode: frontend

Observed: Refresh and page reload kept `010-my-ai-workspace` selected and restored its saved `Documents` / `结构内容阅读` / `InterfaceExplanation()` position. The snapshot had no document problems. The cleanup fixture separately displayed 14 document problems during the project-isolation check.
Evidence: ![项目刷新后恢复阅读位置](./_AI-verification/project-01.jpg)
Judgment: PASS

## Test UI.Reading.02 — Read all six entities

Action: Navigate Environment → Domain → Aspect → expand a Feature → inspect its source tree → select an interface.
Expected: Feature remains an internal card title without a separate Feature label or introduction; the source tree lists only real files and actual line counts; selecting an interface shows its signature, description and literal text pseudocode in the reading pane.
Evidence Mode: frontend

Observed: The `Feature 卡片` remains the card title; expanding it showed the existing description without adding a Feature tag. After the source-state removal, the source tree lists real files with actual line counts, while the selected `InterfaceExplanation()` and its literal signature and pseudocode remain visible.
Evidence: ![Feature、实际源码与接口文字阅读](./_AI-verification/source-removal-01.jpg)
Judgment: PASS

## Test UI.Context.03 — Isolate project reading position

Action: Select a valid project, choose a Domain/Aspect/interface, switch to another valid project, and return to the first project.
Expected: Focus clears while the new project is loading, no previous project's child selection appears in the new project, and each project's valid saved position restores independently.
Evidence Mode: frontend

Observed: The earlier run recorded switching to a disposable fixture and restoring `InterfaceExplanation()`, but its screenshot evidence is missing. In the current live catalog only `010-my-ai-workspace` is available, so I could not repeat the cross-project UI action without creating a fixture. Automated UI tests still cover a late response, saved Focus isolation, and retry.
Judgment: INCONCLUSIVE

## Test UI.Frame.04 — Measure the joint Domain/Aspect outline

Action: At the available viewport, inspect the Domain/Aspect frame, then change the panel widths and heights.
Expected: One continuous outline encloses Domain and Aspect, Environment stays outside it, and the outline follows the resized content without stale edges.
Evidence Mode: frontend

Observed: At 2071×933, the outline remained continuous around Domain and Aspect with Environment outside it. In this final integration run, pointer dragging changed the structure/interface ratio from 57 to 62; the outline stayed aligned. Dragging the Feature/source splitter changed its value from 65 to 70 and back to 65. Reload restored ratios 57 and 65. The live screenshot was captured and visually inspected in the Codex conversation.
Evidence: ![调整面板后 Domain 与 Aspect 的联合外框](./_AI-verification/frame-04.jpg)
Judgment: PASS

## Test UI.Divider.05 — Adjust and restore layout

Action: Use keyboard controls and pointer dragging on workbench separators, reach the configured bounds, reload, and inspect a narrow viewport.
Expected: Separators expose their orientation and bounds, keyboard and pointer adjustments stay within limits, saved ratios restore after reload, and all panes remain reachable at a narrow width.
Evidence Mode: frontend

Observed: The real divider responded to ArrowDown (30→32), ArrowRight (45→57), End (85) and Home (45); pointer dragging then set the width ratio to 58. Reload restored 58. UI tests confirmed its orientation and 45/85 accessible bounds. The CUA browser surface did not expose a viewport-size control, and browser zoom shortcuts did not change the viewport, so the narrow-window case remains unverified.
Evidence: ![分隔条与布局恢复](./_AI-verification/frame-04.jpg)
Judgment: INCONCLUSIVE

## Stage cleanup counts

Line counts below are source-file diff additions and deletions for each spec stage; tests, docs, package metadata and version edits are excluded.

| Stage | Version | Source added | Source deleted | Commit |
| --- | --- | ---: | ---: | --- |
| B-01 | 1.1.1-alpha | 39 | 8 | `cb0a5b1` + `c1c510a` |
| B-02 | 1.1.2-alpha | 20 | 4 | `2b2d858` |
| B-03 | 1.1.3-alpha | 6 | 6 | `5cc853c` |
| B-04 | 1.1.4-alpha | 0 | 0 | `a03dcc7` |
| U-01 | 1.1.5-alpha | 54 | 10 | `12c35bf` |
| U-02 | 1.1.6-alpha | 3 | 148 | `bee9a72` |
| U-03 | 1.1.7-alpha | 5 | 102 | `b14c9ad` |
| **Total** |  | **127** | **278** |  |

Across Backend and UI source, this is a net reduction of 151 lines. The 278 deleted source lines include obsolete implementations, unused types and helpers, old styles and layout artifacts, as well as lines replaced while tightening parsing and validation. The final ownership inventory contained 53 source files: 53 claimed, zero unclaimed.

## Test UI.Source.06 — Read only real source files

Action: Open the real project, choose UI → Documents → `结构内容阅读`, expand `Feature 卡片`, inspect the source tree and select `InterfaceExplanation()`.
Expected: Environment, Domain, Aspect and Feature remain readable in the existing layout; the source tree and summary contain only real source files and their actual line counts; no source plan or absent-file status is shown; the selected interface retains its signature and literal pseudocode.
Evidence Mode: both

Observed: The live project snapshot returned 200 with two Environments and seven Aspects. Recursive snapshot inspection found no source claim or change-plan fields. The browser showed the Documents reading path, expanded Feature card, real source tree, and selected `InterfaceExplanation()` content. No source plan/status labels appeared. Existing zero-line files continue to report zero in backend and UI tests.
Evidence: [Current API and source ownership evidence](./_AI-verification/alpha-1.1.18-api-reading.json). The corresponding live UI screenshot was captured and visually inspected in the Codex conversation, but the CUA screenshot interface did not provide a local export path.
Judgment: PASS

## Test UI.Interface.07 — Render the complete interface README

Action: Refresh the live project snapshot and select `InterfaceExplanation()`.
Expected: The right pane renders the full interface README, including its H1 signature and Markdown body; interface display does not depend on source ownership.
Evidence Mode: both

Observed: GET `/api/project?name=010-my-ai-workspace` returned 200 with zero errors and warnings. Its `InterfaceExplanation()` payload contained the full README. The current live page displayed the `InterfaceExplanation()` heading and Markdown paragraph in the right pane; the source tree remained independently populated with real files.
Evidence: [Current API and source ownership evidence](./_AI-verification/alpha-1.1.18-api-reading.json). A current browser screenshot was captured and visually inspected in the Codex conversation, but no local screenshot path was exposed by the capture interface.
Judgment: PASS

## Optimization and structure redesign — 1.1.10-alpha

Production source diff: 306 lines added, 1,178 deleted, net reduction 872. Test source diff: 288 added, 334 deleted, net reduction 46. Documentation and interface README files: 211 added, 205 deleted. The production total includes Type Hover removal, reader simplification, exact source-map validation, and the README heading style needed to show the complete interface document.

Validation: Backend 61/61 tests; UI 48/48 tests; Backend and UI typechecks passed; UI lint and production build passed. The live project inventory contains 44 source files, 44 claims, zero unclaimed files, and zero validation errors or warnings.

## Source-state removal counts

| Stage | Version | Production source added | Production source deleted | Test source added | Test source deleted |
| --- | --- | ---: | ---: | ---: | ---: |
| Backend contract and validation removal | 1.1.8-alpha | 6 | 119 | 15 | 83 |
| UI source reading and display removal | 1.1.9-alpha | 27* | 145 | 63 | 135 |
| **Total** |  | **33** | **264** | **78** | **218** |

按阶段 diff 合计，生产源码与样式新增 33 行、删除 264 行；其中 UI 阶段的 27 行新增包含恢复的 9 行 FileRules 注释。相对 1.1.7 基线，生产源码实际新增 24 行、删除 255 行，净减少 231 行。测试文件按 Git 默认重命名识别统计，新增 78 行、删除 218 行，净减少 140 行；覆盖真实文件统计、零行文件、项目请求竞争、API 字段缺失和 UI 渲染。

## Aspect 优化 1/7 — B-01 ProjectDocuments — 1.1.12-alpha

Cursor Agent 审查并建议复用构建完成的 Domain 数组，移除重复 projection。独立验收发现直接复用时 `hasMainDocument` 会意外进入 JSON；主 Agent修正属性枚举性并补充序列化断言，保留 FileRules 内部读取且不改变 API 响应字段。

源码 diff：新增 2 行、删除 9 行，净减少 7 行；测试新增 1 行。验证：`npm test` 61/61、`npm run typecheck`、`git diff --check` 均通过。Cursor 尝试的测试运行器命令未发现测试，未计为通过；主 Agent使用 Backend 正式脚本独立完成全量验证。

## Aspect 优化 2/7 — B-02 FileRules — 1.1.13-alpha

Cursor 与主 Agent逐项核对 FileRules 导出、运行时调用链和测试消费者。`validateDocumentRules` 由 Workspace 调用；`prepareSourceOwnership`、源码 inventory 和校验辅助函数均有测试或内部消费者。未发现可安全删除或合并的实现，本单不改生产代码与测试。

源码 diff：新增 0 行、删除 0 行。验证：Backend 全量测试、类型检查与 diff 检查通过；本阶段只更新版本和验收记录。

## Aspect 优化 3/7 — B-03 Workspace — 1.1.14-alpha

合并单消费者的诊断归一模块到 `loadProject.ts`，以集合操作保留错误/警告去重和错误优先规则，并恢复全部直接边界测试。删除被该模块取代的 `diagnosticOutcome.ts`。独立验收发现 Gateway 实际消费 `projects.ts`，所以保留该转发入口和 Gateway 调用路径，不跨改 Gateway spec。

最终源码 diff：新增 11 行、删除 40 行，净减少 29 行；测试 diff 新增 8 行、删除 21 行。验证：Backend 61/61 测试、类型检查、`git diff --check` 均通过。

## Aspect 优化 4/7 — B-04 Gateway — 1.1.15-alpha

移除项目目录路由上的重复 try/catch，改由 Gateway 统一的错误包装返回 OpenAPI 规范的 `{error}`。新增真实 HTTP 500 测试验证项目目录读取失败时不会额外返回 `projects` 字段；保留客户端断开和服务关闭的资源清理逻辑。

源码 diff：新增 1 行、删除 8 行，净减少 7 行；Gateway 测试新增 16 行。验证：Backend 62/62 测试、类型检查、`git diff --check` 均通过。

## Aspect 优化 5/7 — U-01 Context — 1.1.16-alpha

复用 `documentNavigation.ts` 已有的接口名归一化函数，避免 Focus 高亮逻辑维护重复规则；简化 `setDocsFocus` 中已验证 Environment 后的冗余可选访问。未删除文件，未改变 DTO、持久化层级验证或项目请求隔离行为。

源码 diff：新增 5 行、删除 5 行，净变化 0 行；测试与文档内容无代码行变更。验证：UI 全量测试 48/48、类型检查、lint、`git diff --check` 均通过。真实浏览器操作未在此阶段验证。

## Aspect 优化 6/7 — U-02 Documents — 1.1.17-alpha

移除 `EnvironmentPanel.tsx` 中未消费的 `EnvironmentDoc`、`EnvDomain`、`DomainInterface` 类型 re-export 与未使用的 `DomainInterface` 导入；将仅在该模块内使用的 `DomainSection` 改为私有函数。其余解析、源码树、Markdown 与样式均有消费者，保留。

源码 diff：新增 2 行、删除 3 行，净减少 1 行；文档新增 2 行；没有生产文件删除。验证：UI 全量测试 48/48、类型检查、lint、`git diff --check` 均通过。真实浏览器操作未在此阶段验证。

## Aspect 优化 7/7 — U-03 Layout — 1.1.18-alpha

审查布局、代理入口、样式、拖动与比例恢复实现及消费者后，未发现额外可安全简化或删除项。`diagramAnchors.ts` 与 `envLabelStyle.ts` 在当前工作树中均不存在且无引用；联合外框、分隔条和 Next 转发实现保留。

源码 diff：新增 0 行、删除 0 行；Layout spec 盘点记录新增 1 行。验证：UI 全量测试 48/48、类型检查、lint、生产构建、`git diff --check` 均通过。真实浏览器截图在最终整合阶段检查。

## Aspect 优化累计统计 — B-01 至 U-03

七阶段生产源码合计新增 21 行、删除 65 行，净减少 44 行；测试文件合计新增 25 行、删除 21 行，净增加 4 行。删除生产文件 1 个：`Backend ENV/src/Workspace/diagnosticOutcome.ts`（B-03，逻辑已合并进 `loadProject.ts`）。统计按每阶段相对前一阶段提交的 Git diff 合计，版本、锁文件与文档不计入生产源码行数。

## Final integration — 1.1.18-alpha

验证：Backend `npm test` 62/62、`npm run typecheck` 通过；UI `npm test` 48/48、`npm run typecheck`、`npm run lint`、`npm run build` 通过。运行服务的 UI 与 Backend 均返回 HTTP 200。实时 `/api/project` 归属盘点：43 个源码文件、43 个唯一认领、0 个未认领、0 errors、0 warnings；`InterfaceExplanation()` README 完整存在，见 `alpha-1.1.18-api-reading.json`。浏览器真实页面在 2071×933 下完成接口阅读和两处分隔条拖动/恢复，联合外框保持连续，刷新恢复比例。窄窗口未验证。

证据限制：CUA 截图已在本次会话中捕获并人工检查，但截图 API 未返回可写入仓库的路径。`check_ai_verification.py <project-root> evidence` 仍报告 UI.Context.03 缺截图、UI.Interface.07 缺截图；UI.Source.06 和 UI.Interface.07 的当前 Backend 证据已补齐。UI.Context.03 保持 INCONCLUSIVE，因为当前项目目录中只有一个可选项目，无法在真实 UI 复现切换项目。

## Environment 工具栏位置 — 1.1.11-alpha

将 Alpha 1.1 标题、Workspace 选择、刷新、文档问题入口和项目读取错误移入左侧 Environment/Domain 面板顶部。工具栏不再占据全页顶部；面板窄时控件允许换行。增加渲染结构断言，固定工具栏属于 Environment 面板。

源码 diff：生产源码与样式新增 14 行、删除 10 行，净增加 4 行（这是布局调整，不是代码净清理）；UI 测试新增 2 行断言。验证：UI 48/48 测试通过，类型检查、lint、生产构建通过。真实页面显示 Alpha 1.1、项目选择和刷新位于 Environment 和 Domain 面板内部，Aspect 与接口两栏顶部没有该工具栏。窄窗口的真实浏览器检查尚未完成。
