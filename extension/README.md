# Sales Studio extension

The default side panel opens a standalone workspace. It reads Notion Stock
directly, prepares browser-selected photos, saves reviewed manual listing text
to Notion, and fills Vinted for manual publication. No local app process is
required. Notion remains the inventory source of truth; browser storage holds
working copies, prepared photos and operation records.

The full workspace uses the approved black, white and neutral-gray design:
icon navigation, searchable/filterable product cards, quick details, a full
listing editor, Photos and Settings. The compact side panel fills saved listings.
React, Base UI, Tailwind and icons are bundled locally. No app server or remote
UI scripts are needed.

## Build or update

From the repository root, install the isolated UI dependencies and build its
static assets:

```powershell
pnpm --dir extension/ui install --frozen-lockfile
npm run build:extension
```

Then use **Reload** on the existing extension in `chrome://extensions`, close
old workspace/side-panel tabs, and reopen it from the toolbar. Keep the existing
extension installed to retain this profile's working copies and folder grants.
The manifest key and IndexedDB database/version are unchanged. A build is already
present in this checkout. Real account activation remains a separate check.

## Install and connect

1. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**,
   and select this `extension` directory. Reload the extension after updates.
   Its stable ID is `jjlanfbmjhiodmoamflpjclhfcjhcemb`.
2. Click its toolbar icon, then **Open workspace → Settings → Notion connection**.
3. Share the original **Vendas Online → Sistema / Backend → Stock** database
   with a Notion internal connection. Reading requires **Read content**;
   creating items requires **Insert content**; existing listing/property edits
   require **Update content**. Share the original rather than a linked view.
4. Enter the Stock **data source ID** and token. The current source is
   `039f53e8-80de-4c26-9419-5454c9d1822f`. The token is saved in this Chrome
   profile's local extension storage, restricted to trusted extension contexts.
   It survives Chrome restarts and is not synced to other devices. A previously
   entered session token is migrated automatically while still available.
   Leave the input blank to keep the saved token, or use **Forget saved token**
   to remove it. Local extension storage is not an encrypted credential vault.
   Never paste the token into listing text or source files.

Inventory includes every active Stock state. Search and state filtering are
local views of that direct read. Unavailable optional fields are disabled.
Failed/incomplete queries are reported instead of showing a partial inventory.
Cards use prepared photos only through an explicit saved Notion page ID. Items
without an associated browser photo show a missing-preview state. Names and
folders are never used to guess a match. **Save changes** in quick details can
update a product without photos. Only changed, validated fields are sent, and
clearing an editable optional value explicitly clears that property. Unchanged
existing values, including zero stock, are preserved. Workflow states and
unrelated page content stay unchanged.

## Prepare and save

1. Choose **Photos → Connect folder** (or **Settings → Connect photo folder**). Select
   `H:\O meu disco\Vendas_Online`, the parent containing **01_Inbox** and
   **02_Stock**. This is one saved project connection; both sources are
   discovered and indexed automatically on reopening while read access is
   granted. **01_Inbox-processed** is ignored. An earlier Inbox-only grant
   cannot reach sibling Stock: choose the parent once to upgrade. Matching
   source handles reuse existing browser IDs, drafts, order and Notion links.
   If access is revoked, use **Restore folder access**; if the drive/folder is
   missing, restore it and refresh or reconnect. The browser controls whether
   it offers persistent permission. See [Chrome's permission guidance](https://developer.chrome.com/blog/persistent-permissions-for-the-file-system-access-api).
2. **Photo source** switches between Inbox and Stock without another picker.
   Loose Inbox images appear as **Unassigned Inbox photos**. Select only the
   photos for one item, then choose **Prepare selected photos**. **New product**
   opens this same selection flow. Loose photos are never assumed to form one item automatically.
   Stock is indexed recursively: each folder's **direct** files remain a
   separate candidate, with its full relative path. Category/person folders
   are not flattened. Mixed direct-file/child-folder sources are marked for
   review; only the direct files shown are selected. **Browse archived photo
   sources (99_Arquivo)** exposes clearly labelled archive folders. This
   neither changes Notion state nor guesses an item match from a similar name.
3. The index lists/counts filenames without reading or encoding all images.
   Previews load at most 12 visible source files; preparation runs sequentially
   only for an explicit selection. Refreshing/reopening does not re-encode
   Stock. Unchanged selected content reuses cached JPEGs. Review order and
   excluded-file warnings. JPEG,
   PNG and WebP inputs up to 20 MB and 50 megapixels become browser-prepared
   JPEGs below 8.8 MB, at most 2400 pixels on the longest edge. Transparency
   becomes white. Convert HEIC before importing. Invalid files and duplicate
   photo content within a group are explicitly excluded.
4. Enter the Vinted title and description manually. Confirm the Stock product
   name; category, positive whole-number quantity and notes are optional.
   Text/order edits save as browser working copies with revision history.
5. **Save listing to Notion** creates an item with **Estado = Preparar** and
   **Estado Anúncio = Sem anúncio**; Notion assigns the SKU. Alternatively,
   select an existing Preparar item. On this first link its properties stay
   unchanged unless the checkbox above the save button is ticked, which replaces
   the product fields with the values in the form. Without it, fields you typed
   stay in the editor as unsaved changes. After an item is linked, saving the
   listing also saves the product fields you changed, including explicitly
   cleared optional values. A field that changed in Notion meanwhile stops the
   save and keeps your edits. Values stored by an earlier version that may not be
   edits stay visible, and are sent only after you tick a box in the editor.
   Existing state values are always preserved. Saving the full listing still requires prepared photos,
   reviewed exclusions, a title, description and valid listing fields.
6. A **Listing for Vinted** section contains readable title, description and
   ordered photo references plus a JSON identity/revision record. Later saves
   update only this group's managed blocks, preserving unrelated page content.
   Photo references identify the selected directory, item directory and files;
   photos are not uploaded to Notion and no Drive sharing link is created.
   The status distinguishes listing saves from Stock-property updates.

Photo indexing runs in the background. Products can be opened, edited and saved
while it runs, and the workspace shows a message until it ends.

**Refresh photo index** updates source candidates without changing working
drafts. **Refresh selected photos** checks just that item's
selected files; changed content produces a revision requiring review and
another Stock save. Missing/unreadable sources preserve cached drafts. Empty
sources, unsupported filenames, permission denial, missing drives and decode/
cloud-placeholder errors are reported separately. Folder handles persist,
but Chrome may require reauthorization. Clearing browser data or removing the
extension can erase working copies/photos; Notion retains saved listings and
references. Existing local-app drafts stay separate and are not migrated.

## Recover an interrupted save

Reopening the workspace never replays a create or fill. Use **Check saved listing**
or **Check product save** for a pending save. An uncertain create is resolved by exact
group identity across Stock pages, including renamed products. Only one
confirmed match can be linked; a second page is never blindly created.
Rate-limited checks preserve progress. Completed unsuccessful passes can be
checked again, including when Notion exposes child blocks late. Known managed
block/property updates can be completed explicitly. Ambiguous/conflicting
results stay pending for inspection in Notion.
Product-field writes retain a durable pending record if the subsequent
confirmation read fails. Explicit recovery checks current values before any
retry and keeps unfinished listing edits. Listing recovery shares the product
save lock and rereads the pending operation before writing. A recovered create
does not replay its original product fields over later Notion edits.

## Fill Vinted

Open Vinted's new-listing form, select its actual tab in the side panel,
and choose **Fill saved listing**. Only the current revision saved to
Notion can fill. The worker relays ordered JPEGs, title and description through
the existing form adapter. Set price, category and other required fields on
Vinted, review everything and submit manually.

A fill counts as done only when the Vinted page confirms the title, description
and photos. Otherwise the panel shows the page's reason and what is missing.

Opening a tab does not fill it. Concurrent fills of one tab are rejected.
An interrupted worker leaves a durable record; inspect Vinted and use
**I checked Vinted · allow another fill** before an explicit retry.

## Repeatable verification

From the repository root:

```powershell
npm run test:standalone
npm run test:extension-ui
node tests/extension-connection.cjs
node tests/extension-photo-sources.cjs
node tests/extension-metadata.cjs
node tests/extension-quick-save.cjs
node tests/extension-recovery-race.cjs
node tests/extension-recovery-race.cjs extension/studio-notion.js --unknown-create
pnpm --dir extension/ui typecheck
npm run lint
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

The standalone test needs Node 22+ and installed current Chrome/Chromium.
Set `STUDIO_TEST_CHROME` to its executable if needed. It loads the actual
unpacked extension in a disposable profile through Chrome's test debugger.
Synthetic photos use real OPFS handles, IndexedDB, Web Locks and canvas.
Only desktop picker permission and HTTPS Notion/Vinted responses are replaced.
No live account is used. Coverage includes two loose Inbox PNGs, a 1,368-file
nested Stock tree, mixed/archive folders, lazy preparation, parent-connection
migration, permission recovery, concurrent scans, pending saves
after reopen, late Notion blocks, rate limits, unrelated-content preservation,
accepted Stock edits, stale revisions, and the real worker/content/adapter
handoff with untouched price/category and zero submit/choice clicks.
The native picker, actual H: mount and live account selectors still need a
manual smoke check. Launching test Chrome requires environment approval.
The production UI checks also exercise real entrypoints, no-photo edits,
photo selection/order/linking, persisted unsaved forms, guarded navigation,
keyboard focus and layouts at 1440, 1280, 390 and 360 pixels. Captures and the
latest result are under `docs/ui/production-evidence/`.

## Historical local-app workflow

**Settings → Advanced → Open previous workspace** preserves the earlier vanilla
standalone interface. The historical local-app UI remains in `legacy-sidepanel.html`.
Its settings, AI flows and localhost permissions serve that workflow only.
See [LEGACY.md](LEGACY.md) for its original setup and tests. The standalone
slice uses manual text; AI-provider choice and Google Drive API remain deferred.
