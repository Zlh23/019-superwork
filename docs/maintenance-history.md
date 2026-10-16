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
