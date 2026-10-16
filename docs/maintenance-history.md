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
