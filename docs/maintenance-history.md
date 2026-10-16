# Maintenance history

This document records implementation and cleanup work. Its entries are development history, not project Features.

## Alpha 1.1 cleanup

### UI Documents

- Removed unused `parseDomainMaintainedState()`, `formatOverviewMarkdown()`, and `markTypeRefsInHtml()`.
- Removed unused overview types, view, parser, aliases, and normalization helper.
- Removed unused `.overview-sections` CSS and made `TYPE_REF_RE` private.
- Removed type hover, type directory parsing, and `{{Type}}`/Domain interface text enhancement; interface README content renders as Markdown.
- Removed unused `EnvironmentPanel` type re-exports and made `DomainSection` private.
- UI implementation details and cleanup inventory were moved out of `_docs/_UI-ENV/Documents/document-reading.md` so that Aspect content describes product behavior only.

### UI Layout

- Removed the unused `diagramAnchors.ts` and `envLabelStyle.ts` files after checking for consumers.
- Renamed the workbench container class to `workbench-panel` and removed an obsolete entrance animation.
- Kept the Focus fade transition and switched it to `--workbench-ease`.
- Confirmed the layout code, styles, types, and tests had no further safe cleanup candidates at that stage.
- Moved this maintenance record out of `_docs/_UI-ENV/Layout/workbench.md` so Aspect content describes product behavior only.

## Alpha 1.1 Feature Group structure — 1.1.19-alpha

- Replaced recursive standalone Feature cards with Feature Group cards containing a Markdown list of one-sentence project Features.
- Required every Feature Group to contain at least one Feature; empty groups produce a Backend document diagnostic and are omitted from UI rendering.
- Updated all seven Aspect specs to describe project capabilities as group headings with sentence list items.
- Updated App Bridge DTO/OpenAPI contract and added parser, validation, and UI rendering coverage.
- Kept work and cleanup history in this document, outside the project Feature model.
- Verification: Backend tests 61/61 and typecheck passed; UI tests 49/49, typecheck, lint, and production build passed.
- Live project snapshot contains 7 Aspects, 21 Feature Groups, and 75 Features, with 0 empty groups, errors, or warnings.

## Feature Group 标题校准 — 1.1.20-alpha

- 重写 Backend 与 UI 七份 Aspect spec 的 21 个 Feature Group 标题，让标题明确表达提供的项目能力或阅读结果。
- 仅替换标题，没有删除或改写项目 Feature 条目，也没有删除实现代码。
- 由 Cursor Agent 分别处理各 Aspect，主 Agent 独立检查每份 spec 的 diff 和 Feature 列表。
- 验证：`git diff --check` 通过；Feature 列表逐项未改。未运行代码测试，因为改动仅涉及文档标题。
## Move source and interface navigation above the README — 1.1.21-alpha

- Moved the Aspect source tree and interface list side by side into the right interface pane, above the selected interface README; the middle pane now contains Aspect Feature Groups.
- Removed the obsolete Feature/source height split and its persisted `designSplit` setting.
- Updated the Layout and Documents specs to match the new reading order.
- Verification: UI tests 49/49, typecheck, lint, and production build passed. No screenshot-based acceptance was used.

## Swap the right-pane navigation columns — 1.1.22-alpha

- Placed the interface list on the left and the source tree on the right, side by side above the README.
- Updated the Layout and Documents specs to state the exact left-to-right order.
- Verification: UI tests, typecheck, lint, and production build passed.

## Store project structure in one JSON file — 1.1.23-alpha

- Migrated the project structure, Feature Groups, interface Markdown, and source ownership map into `_docs/project.json`; the Backend now reads JSON only.
- Removed the old Project, Environment, Domain, interface Markdown, and standalone source map files from `_docs`; retained the seven development specs, architecture note, OpenAPI document, and this history.
- Updated the development specs and interface descriptions to match JSON-only reads. The App Bridge response shape and UI reading behavior remain unchanged.
- Verification: Backend tests 56/56 and typecheck passed; UI tests 49/49, typecheck, lint, and production build passed. The live project snapshot has 2 Environments, 7 Domains, 7 Aspects, 21 Feature Groups, 76 Features, 13 Interfaces, and zero errors or warnings. All 43 source files are claimed.

## Agent document management and distribution summary — 1.1.24-alpha

- Added a loopback-only Streamable HTTP MCP endpoint at `/mcp` with list, read, create, update, and delete tools for Environment, Domain, Aspect, and source ownership.
- MCP document writes validate the full project before atomically replacing `project.json`. Cascade deletion never edits source files or source claims; if the resulting project fails validation, the operation reports an error and preserves the JSON. Source claims can be changed separately through their MCP tools.
- Updated Backend setup and MCP documentation, the Gateway Aspect spec, and source ownership inventory.
- Removed the source-extension selector from the UI distribution chart and simplified its layout: selected scope statistics align left, overall statistics align right, and both show lines before files. Removed 76 net production lines and 13 net test lines across this UI cleanup.
- Verification: Backend tests 62/62 and typecheck passed; MCP Streamable HTTP integration tests 6/6 passed; UI tests 48/48, typecheck, lint, and production build passed. Live App Bridge project reads returned HTTP 200, MCP initialization returned HTTP 200, and `git diff --check` passed. No screenshot-based acceptance was used.

## Environment communication tabs — 1.1.25-alpha

- Removed the Environment “分工” tab and its retired parsed section; Environment intros now expose only “依赖” and “通信”.
- Added concrete communication details for both Environments: Backend HTTP/MCP interfaces and UI-to-Backend HTTP requests/proxy behavior.
- Verification: `git diff --check` passed; the live project snapshot returned the updated Environment intro text. No screenshot-based acceptance was used.


## Feature 摘要与详细描述 — 1.1.26-alpha

- 将七个 Aspect 中的 80 个 Feature 从字符串升级为 `summary` 与 `descriptionMarkdown` 两部分，原有 80 条摘要逐字保留。
- Feature 详情分别依据对应 spec、实现和测试补充；前端将组内 Feature 呈现为可展开内容，Feature 仍属于 Feature Group，不支持递归子卡片。
- 将项目 JSON schemaVersion 更新为 2，并同步读取校验、App Bridge DTO、OpenAPI、MCP 输入约束及前端显示。
- 不兼容迁移旧 Markdown；当前项目唯一读取格式为 `_docs/project.json`。
- 主 Agent 按七个 Aspect 与 Cursor Agent 分别协作；HTTP Gateway 案例由主 Agent独立校正描述后验收。
- 验证：Backend tests 63/63、typecheck 通过；UI tests 48/48、typecheck、lint、production build 通过；`git diff --check` 通过。80 条 Feature 均有非空详情，80 条旧摘要逐字保留；真实 Backend `/api/projects`、`/api/project` 与 UI 代理、页面均返回 200，快照为 22 个 Feature Group、80 个 Feature、0 errors/warnings；源码归属检查覆盖 43 个源码文件。No screenshot-based acceptance was used.


## MCP-first Agent project-data access — 1.1.27-alpha

- Added repository-wide Agent rules requiring all reads and mutations of `_docs/project.json` project data to use Backend MCP; direct file, script, or formatter edits are prohibited.
- Added user-level Cursor MCP configuration (`~/.cursor/mcp.json`), Claude Code project configuration (`.mcp.json`), and an always-applied Cursor rule. Updated Backend setup instructions.
- Changed Gateway to manage one Streamable HTTP transport per MCP session, allowing concurrent Agent connections and reconnect after session close; idle sessions expire after 30 minutes.
- Verified Backend tests and typecheck, direct Streamable HTTP MCP client access, and later Cursor Agent access to the user-level MCP configuration.


## Action-based Alpha Workspace MCP — 1.1.28-alpha

- Replaced 20 operation-specific MCP tools with four scope tools: `environment`, `domain`, `aspect`, and `source_ownership`. Each accepts an `action` JSON field (`list`, `read`, `create`, `update`, or `delete`) while retaining per-action parameter validation.
- Updated the Backend MCP guide and version metadata. Cursor's project-data operations continue to require the explicit project directory name in `project`.
- Verified the Backend MCP tool catalog over live Streamable HTTP: it reports version `1.1.28-alpha` and exactly the four consolidated tools. The Backend test suite passes (64/64), and project documentation was synchronized through Backend MCP.
- Cursor Agent still reports its cached pre-refactor tool catalog after the Backend restart, so end-to-end Cursor revalidation remains pending a full Cursor application restart and a fresh tool-list check.


## Aspect path and interface search — 1.1.29-alpha

- Added `aspect` MCP action `search`, which accepts an exact `implementedInterface` signature and returns matching interface Markdown, the implementing Aspect, its Feature Groups, and claimed source paths.
- Unified hierarchy addressing into a single `path` parameter using `Environment//Domain//Aspect`; renamed the JSON Aspect identity to its visible `aspect` name and removed the duplicate Markdown-file ID/title pair.
- Migrated the active project through Backend MCP to schemaVersion 3, including all seven Aspect names and source ownership references. No direct project JSON edits were used.
- Updated the UI snapshot identity to the full Aspect path, the App Bridge OpenAPI contract, source rules, architecture notes, and MCP usage documentation.
- Added a cache-busting query to the user-level Cursor URL (`?v=3`) so Cursor can rebuild the MCP client/tool catalog for this schema update.
- Verification: Backend tests 66/66 and typecheck pass; UI tests 48/48, typecheck, lint, and production build pass; live project snapshot returned HTTP 200 with no diagnostics; interface search returned the matching Aspect and source paths; `git diff --check` passed.

## MCP lists include item descriptions — 1.1.30-alpha

- Environment lists now show each Environment introduction and its child Domain introductions; Domain lists show each Domain introduction and its child Aspect summaries.
- Aspect summaries are composed from Feature Group titles and Feature summaries. Source ownership lists now include each owning Aspect's path and Feature summary.
- Preserved detailed read results and added list-result coverage for all four MCP scopes.
- Updated the user-level Cursor MCP URL cache-buster to `?v=4` for the revised list-result contract.

## Per-project toolbar version label — 1.1.31-alpha

- Separated the Alpha 1.1 App Bridge protocol version from the project-specific toolbar label. The label is stored as `versionLabel` in each project's `project.json` and returned as `projectVersionLabel` in the project snapshot.
- Added `environment` MCP action `configure` to set that project's label without adding another MCP tool; an empty label hides it.
- Moved the label to the far right of the Environment toolbar and removed the hardcoded Alpha 1.1 toolbar text.
- Set the existing project's label to `Alpha 1.1` through Backend MCP and updated the user-level Cursor MCP URL cache-buster to `?v=5`.

## Dot-separated hierarchy paths — 1.1.32-alpha

- Changed Environment, Domain, and Aspect paths from `Environment//Domain//Aspect` to `Environment.Domain.Aspect`; source file paths retain `/`.
- Migrated all active project source ownership references through Backend MCP and verified the live project snapshot has no diagnostics.
- Updated MCP usage docs, source ownership rules, App Bridge path description, and hierarchy tests. No legacy `//` hierarchy path is accepted.
- Updated the user-level Cursor MCP URL cache-buster to `?v=6` for the updated path contract.
- Verification: Backend tests 66/66 and typecheck pass; UI tests 48/48, typecheck, lint, and production build pass; live MCP rejects old paths and returns 44 migrated source mappings; project snapshot has zero diagnostics.

## UI warning panel — 1.1.35-alpha

- Added a draggable, collapsible floating panel for document warnings; hard errors remain in the Environment toolbar.
- Assigned the panel source to the UI workbench Aspect through Backend MCP.
- UI typecheck and lint pass; the live project status reports no warnings.

## MCP project status — 1.1.36-alpha

- Added the read-only `status` MCP tool, returning the explicit project name and its current document warnings.
- Kept warnings in the structured result so future status categories can be added without changing the current warning semantics.
- Updated the Backend and Agent MCP usage instructions; verified the tool over live Streamable HTTP.

## Feature Group categories — 1.1.37-alpha

- Renamed the 22 Feature Group headings across all seven Aspects to concise category labels through Backend MCP.
- Preserved the 75 Feature titles and their detailed descriptions; the existing UI renders each title and its expandable detail.
- Backend and UI typechecks pass; the live MCP status reports no warnings.
