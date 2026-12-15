# Sales Studio extension integration

27 November 2026. Approved monochrome layout implemented in the extension's
normal workspace and compact companion. This is an implementation/evidence
record. Task status remains in [the Auto Sales task](https://app.notion.com/p/4209915b8a36816ba447d7ff3947275a),
coordinated by Command Center.

## Delivered surfaces

- Icon navigation for Inventory, Photos and Settings.
- Searchable product cards with state/category filters and explicit cached photos.
- Quick product editing, including products without browser photos.
- Full listing editor with explicit destination, field-update consent, photo order
  and main photo selection.
- Photo source connection, selected-photo preparation, excluded-file review,
  permission repair and cached working items.
- Trusted-local connection settings and token Forget.
- Compact saved-listing and Vinted-tab selection with explicit fill and retry.

The palette uses black, white and neutral gray. Status icons and labels carry
meaning independently of color. Product photos retain their original colors.
No fictional products, generated photos, demo controls, scenario switches or
reset controls are included in production.

## Implementation boundaries

`extension/ui` is an isolated React/TypeScript package with Base UI primitives,
Tailwind and Lucide icons. Vite bundles all UI code locally for MV3. The normal
HTML entries load local CSS/modules and the existing store/Notion/photo services.
There is no local application server or remote UI code dependency.

The manifest key and extension ID (`jjlanfbmjhiodmoamflpjclhfcjhcemb`) are retained.
IndexedDB remains `sales-studio`, version 1, with the same drafts/photos/roots/
operations stores. Existing blobs, handles, histories, page IDs and pending
operations are retained. UI forms and metadata confirmation records use the
existing operations store. Inventory/photo joins use explicit saved page IDs.
No name matching or automatic photo grouping is introduced.

`inventory-legacy.html` retains the previous standalone workspace, available
through Settings → Advanced. Its destination carry-over bug is fixed. The
older localhost app remains a separate historical workflow.

Root TypeScript excludes the two independent UI packages to avoid mixing their
React declarations. Each package has its own strict compiler check. Dependency
directories are ignored recursively. Generated production assets are present
under `extension/ui/dist`.

## Save and recovery corrections

- Quick saves send only changed validated properties. Existing unchanged zero
  quantities are preserved. New listing saves retain their positive-quantity
  constraints. Explicit empty optional values clear only those properties.
- Full listing/property consent is separate. State and unrelated content are
  preserved. Preparar guards still apply to new links.
- Entered local prices survive working-copy saves and the later explicit create.
- Token migration, connection replacement and Forget share one cross-tab lock.
- Nested source-index warnings propagate into the overall connection summary.
- A successful metadata PATCH followed by failed confirmation remains pending.
  Recovery reads current values before retrying and does not duplicate a
  confirmed write. Definite rejected PATCH requests can clear pending.
- Listing recovery serializes by working group and product page, then rereads
  the operation identity. A second recovery cannot overwrite a newer metadata
  edit. Recovering an atomic create preserves later product-field edits.
- Product-field recovery retains listing edits not yet saved. Unsaved forms
  survive reopening, and save/discard navigation waits for completion.
- Filling uses the saved revision, explicit prepared photo order, existing
  worker/adapter guards and manual final publication. Interrupted attempts
  require acknowledgement before retrying.

## Verification

| Command | Result |
| --- | --- |
| `pnpm --dir extension/ui typecheck` | Passed |
| `pnpm --dir extension/ui build` | Passed, final build at 09:13 UTC |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | Passed |
| `node node_modules/eslint/bin/eslint.js .` | Passed |
| `node tests/extension-connection.cjs` | Passed, two contexts and paused migration |
| `node tests/extension-photo-sources.cjs` | Passed, metadata-only index and partial warnings |
| `node tests/extension-metadata.cjs` | Passed, post-write confirmation failures and definite write rejection |
| `node tests/extension-quick-save.cjs` | Passed, unchanged zero, local price, retained listing edits |
| `node tests/extension-recovery-race.cjs` | Passed, gated three-context recovery/metadata race |
| `node tests/extension-recovery-race.cjs extension/studio-notion.js --unknown-create` | Passed, no product-field replay |
| `node tests/standalone-browser.cjs` | Passed, 11 reported groups |
| `node tests/extension-ui-browser.cjs` | Passed, all 6 groups, zero browser exceptions |
| `npm test` | 77/78, unchanged unrelated listing-generation prompt-copy mismatch |

Browser fixtures load the actual unpacked extension with its stable ID in
disposable headless Chrome profiles. Synthetic photos use real OPFS handles,
IndexedDB, Web Locks and canvas. Notion/Vinted are intercepted. No real accounts,
H: files or source photos are used. The UI suite checks 1440/1280/390/360 widths,
keyboard focus, unsaved forms, quick saves, photo selection/order/linking and the
normal companion → worker → content adapter flow with no publication clicks.

Current captures and machine result: [production-evidence](production-evidence/).
Older prototype captures are historical design evidence only.

## Stable build identity

Final production build: `shared-CJVs-bjJ.js`, 27 November 2026 at 09:13:01 UTC.

| File | SHA-256 |
| --- | --- |
| `extension/ui/dist/workspace.js` | `1580EB1D067880D629DED2B0ECE8DD7927E4E52E9B4B41CBEEFA6FD3804F371A` |
| `extension/ui/dist/panel.js` | `F62B560408A5AFF8040B87C5D82C4A1D14252C03F405B3B9EFB5A897A7DA7C01` |
| `extension/ui/dist/shared-CJVs-bjJ.js` | `0541489A74FA5EA508E01C8E5FD4C82E136EB284EE982DCA2929D4CCBB6556C7` |
| `extension/studio-notion.js` | `3355EC22BCB3F828A3FA5089AA5E5BF521E43DA4DCEEACD434A0086BB38E3F55` |
| `extension/ui/src/store/studio.tsx` | `471AB7366882FE65300E02F6275DF47A4D727560EC0AAE8F210F53D7B056C39D` |

## Reload and limits

Build/install/reload instructions are in [extension/README.md](../../extension/README.md).
Use Reload on the existing extension, close old workspace/companion tabs, reopen
from the toolbar, then Open workspace. Settings retains the saved connection.
Do not uninstall or clear extension storage when updating.

First live activation is separate and unverified: native Windows folder picker,
H: mount/cloud availability, actual Notion sharing/permissions/writes and signed-in
Vinted selectors. No live writes, publication, commits or pushes were performed.
Full screen-reader coverage and large real-inventory performance remain unverified.
Web Locks coordinate extension tabs. Notion provides no atomic compare-and-swap
for external edits between preflight reads and PATCH requests.

The independent review also reported all six actual-unpacked browser groups
passing on unchanged production source/bundle hashes. Its fixture copy changed
only the evidence directory. The final lead fixture explicitly selects the saved
listing before checking its preview, and waits for dialog closure before the
next guarded navigation. Both retain all fill and zero-publication assertions.
Final independent verdict: PASS for the authorized synthetic/offline scope,
with no remaining code blockers. Live activation is still separately unverified.

Implementation stops for the requested project assessment. No AI/Drive features
or further design iteration were started. Changes remain uncommitted and unpushed.
