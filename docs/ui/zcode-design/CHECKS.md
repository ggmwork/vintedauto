# Design verification

Checked on 22 November 2026 using the isolated prototype and fictional fixtures.

These are historical prototype captures, made before the final monochrome
implementation. The current production UI evidence is in
`../production-evidence/`; production integration checks are documented in
`../production-integration.md`. Prototype scenarios do not validate real services.

## Completed checks

| Check | Result |
| --- | --- |
| Prototype strict TypeScript, including unused locals and parameters | Passed |
| Parent project's installed TypeScript compiler with incremental writes disabled | Passed |
| ESLint over the prototype source and checks | Passed |
| Static single-file Vite build | Passed |
| Assert-based parsing, filtering, photo-order, destination and fill guards | Passed |
| Semantic text contrast on status surfaces | Success 5.55:1, warning 5.25:1, error 5.30:1 |
| Input border against the representative light page surface | At least 3:1 |
| Isolated Chrome functional checks | 15 groups passed |
| Unhandled browser exceptions | 0 |

The final browser results and capture time are recorded in
[browser-checks.json](evidence/browser-checks.json).

## Browser coverage

The browser runner loads the built HTML from disk in a disposable headless Chrome
profile. HTTP and HTTPS requests are blocked. The runner exercises the rendered
controls through mouse and keyboard events and checks the persisted fictional state.

1. Search, status/category filters, clearing filters and no-results feedback.
2. Unsaved-change decisions, snapshot-safe save and per-item destination.
3. Full editor, saved photo order and reopening persisted demo work.
4. Failed save retaining values and a successful explicit retry.
5. Pending-save confirmation after reopening, with one product retained.
6. Metadata-only editing for a product without photos.
7. Stale-edit recovery that keeps the working form.
8. Empty inventory and connection-error scenarios.
9. Saved-token/forget simulation and explicit folder repair.
10. Archive visibility retaining the selected photos.
11. Explicit photo selection creating a local item with a new destination.
12. Explicit existing-item linking without a duplicate inventory card.
13. Narrow layout, detail-sheet keyboard focus, full editor and closing details.
14. Compact companion, required tab selection and one-shot simulated fill.
15. Interrupted fill requiring acknowledgement before a successful retry.

Screenshots cover 1440, 1280, 768, 390 and 360 pixel widths. Overflow assertions
cover the document and visible dialog containers. The narrow photo controls wrap
onto their own row.

## Corrections made during review

- Save results use a product ID and frozen form snapshot.
- Destinations are derived from the selected product.
- Save and continue waits for confirmation before changing selection.
- Demo changes and pending confirmation survive reopening.
- Numeric values use the same validated parsing for display and saved snapshots.
- The full editor's textareas use Base UI Field controls for label association.
- Selects, menus and tooltips render above the full editor.
- Local item identity is separate from its Notion page identity.
- Linking merges the working item into the chosen inventory card.
- Unsupported files are disabled, and lost folder permission has an actionable repair.
- Input borders and semantic status text were adjusted after contrast measurement.
- Prototype source uses local relative imports and explicit React types so it also
  passes the parent project's compiler.

## Review evidence

- [Desktop inventory](evidence/inventory-desktop.png)
- [1280 pixel inventory](evidence/inventory-1280.png)
- [Full editor](evidence/full-editor.png)
- [Photo ordering](evidence/photo-order.png)
- [New product](evidence/new-product.png)
- [Photos](evidence/photos.png)
- [Settings](evidence/settings.png)
- [Narrow workspace](evidence/workspace-narrow.png)
- [Narrow details](evidence/details-narrow.png)
- [Narrow full editor](evidence/full-editor-narrow.png)
- [Narrow photo ordering](evidence/photo-order-narrow.png)
- [Tablet workspace](evidence/workspace-tablet.png)
- [Compact Chrome companion](evidence/chrome-sidepanel.png)
- [Failed save](evidence/failed-save.png)
- [Pending confirmation](evidence/pending-save.png)
- [Stale edit](evidence/stale-edit.png)
- [Empty inventory](evidence/empty-inventory.png)
- [Connection error](evidence/connection-error.png)
- [Interrupted fill](evidence/interrupted-fill.png)

## Limits

The prototype simulates Notion saves, token management, folder permissions and
Vinted filling. It uses a simplified local snapshot and conflict model. Production
metadata edits need the separate validated integration described in DESIGN.md.
Real-service behavior, extension data migration, production performance and full
screen-reader coverage require the production implementation stage.

Generated sample photography is reused for alternate-angle IDs. The photo-order
checks verify the ordered IDs and filenames. Distinct source photos will be used
by the production extension.
