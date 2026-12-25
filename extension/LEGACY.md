# Historical local-app workflow

These instructions apply to `legacy-sidepanel.html`, reached through the
historical-workflow link. The default panel and workspace operate directly
in the browser as described in [README.md](README.md).

Unpacked Chrome Manifest V3 extension for the Vinted autofill MVP.

## What it does

- reads a reviewed draft handoff from the local app
- detects the supported Vinted create-listing page
- fills title, description, core metadata, and ordered images
- leaves price and category for manual Vinted entry for now
- fills the first PT later-field profile block from the app handoff
- stops before publish

## Load in Chrome

1. Open `chrome://extensions`
2. Turn on `Developer mode`
3. Click `Load unpacked`
4. Select the repo `extension/` folder

After code changes, click `Reload` on the unpacked extension card so Chrome
uses the latest manifest and service worker.

Expected stable ID for this repo extension:

- `jjlanfbmjhiodmoamflpjclhfcjhcemb`

## First-run settings

Open the extension side panel and confirm:

- `Local app origin`
- `Vinted create-listing URL`

Optional app-side bridge setting:

- the app now defaults to the stable repo extension ID
- keep `NEXT_PUBLIC_VINTED_EXTENSION_ID` only if you want to override that ID
- the app button now keeps the simple `/api/drafts/:draftId/fill-on-vinted` launch route
- clicking the extension toolbar icon opens the Chrome side panel
- the side panel can stay open beside Vinted and fill one queued item at a time

Default values assume:

- app: `http://127.0.0.1:3000`
- market: `https://www.vinted.pt/items/new`

## New from Inbox

The side panel uses the app’s configured watcher. For Sales Studio the watched
folder is `H:\O meu disco\Vendas_Online\01_Inbox`. Copy each complete item
subfolder into it. The existing watcher moves imported source photos under
`01_Inbox-processed`. A paused watcher shows previous imports and leaves new
files in Inbox.

1. Share the original **Vendas Online → Sistema / Backend → Stock** database
   with an internal Notion connection that has **Read content** and
   **Insert content**. In the local app environment, set
   `NOTION_STOCK_WRITE_TOKEN` to that connection’s token and
   `NOTION_STOCK_DATA_SOURCE_ID` to `039f53e8-80de-4c26-9419-5454c9d1822f`.
   The existing `NOTION_STOCK_READ_TOKEN` serves the Preparar queue.
2. Generate a separate local access key with
   `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`.
   Set it as `VINTEDAUTO_INBOX_EXTENSION_TOKEN` in the app’s local environment.
   Start one app process for the active local database with
   `pnpm dev --hostname 127.0.0.1`. Reload the unpacked extension and paste
   the local access key in **Inbox access**. Chrome keeps the key for the
   browser session. Keep both Notion tokens in the server environment.
3. Choose **New from Inbox → Load Inbox** and select a group. Check the photo
   order and generate with the configured listing AI. Review the Vinted
   title and description and confirm the Stock product name. Category,
   quantity and notes are optional. **Save to Stock** sets **Estado** to
   **Preparar** and **Estado Anúncio** to **Sem anúncio**. Notion assigns the
   SKU. The photo-link property stays blank.
4. Choose **Fill saved draft** on Vinted’s create-listing page. The extension
   fills the saved copy and photos. Set price, category and any remaining
   fields in Vinted, then submit manually. You can reopen the local draft
   and save copy edits from **New from Inbox**.

The local draft stores the group ID, confirmed fields and the Notion page ID.
If the create response is lost, use **Check Stock save**. The app searches
for the original product name and an exact group marker in the page body.
It links a single match and preserves the same draft. If the page was renamed,
the marker removed, or no unique match appears, review the original title in
Notion. Keep the existing local database while investigating. **Check Stock
save** only checks for a page and will keep an unresolved save pending.

## Existing Notion Stock items

1. In Notion, create an [internal connection](https://developers.notion.com/guides/authorization/overview#internal-connection-auth-flow-set-up)
   for the workspace with **Read content** enabled. Leave insert and update disabled.
2. Open the original **Vendas Online → Stock** database. In its **•••** menu,
   choose **Add connections** and select the connection. If viewing a linked
   database, share the original database with the connection.
3. Add these settings to the app’s git-ignored `.env.local`.

   ```dotenv
   NOTION_STOCK_READ_TOKEN="<internal connection token>"
   NOTION_STOCK_DATA_SOURCE_ID="039f53e8-80de-4c26-9419-5454c9d1822f"
   ```

   Use an existing vision-capable **listing** route from the app’s AI settings.
   Restart the app with `pnpm dev --hostname 127.0.0.1` and use
   `http://127.0.0.1:3000` in the extension settings. Keep the pilot app bound
   to loopback without a public reverse proxy. The routes check the stable
   Chrome extension origin and a loopback host. The Notion token stays on the server.
4. Reload the unpacked extension. In the side panel, choose **Notion · Preparar → Load queue**,
   select one item, pick photos, and choose **Generate draft**. The order
   shown below the picker is the upload order. The pilot takes up to four
   JPEG, PNG or WebP photos, up to 12 MB each and 24 MB total.
5. Review the generated title and description, then choose **Save draft**.
   Open Vinted’s new listing page and choose **Fill saved draft**. The pilot
   fills photos, title and description. Set price, category and any other
   required fields on Vinted, then submit manually.

The queue uses the [Notion data-source query](https://developers.notion.com/reference/query-a-data-source)
at API version `2026-03-11`. It reads **Produto** and **Estado**, filters
**Estado = Preparar**, and sorts by **Data Publicação** descending. Drafts
are linked locally by Notion page ID. If the AI call fails after the photos
are saved, choose **Retry with saved photos**. Reloading the queue recovers
the linked local draft.

### Offline review fixture

Run these commands from the app directory to compile and run the pilot fixture.

```powershell
npm exec -- tsc -p tsconfig.tests.json
node --require ./tests/register-path-alias.cjs --test .test-build/tests/notion-stock-pilot.test.js
```

The fixture supplies paginated Notion rows, two generated test photos and an
Ollama response, then runs the extension worker and content message handlers
with a simulated Vinted form. It uses a temporary local database and covers
the persisted edits and fill result, including the untouched price/category
fields and absence of choice clicks or submit actions. No account setup is
needed. A second test holds the first fill between photos and verifies the
same tab rejects another fill while a separate tab can proceed.

The folder fixture imports two temporary Inbox subfolders through the existing
watcher and tests a paused watcher, Stock field validation, a lost create
response, rate and permission errors, and the protected copy-only handoff.

## App-side trigger

From a ready draft in the app:

- click `Fill on Vinted`
- or click `Fill and next` from the review queue
- app path:
  the app opens `/api/drafts/:draftId/fill-on-vinted`, which redirects to Vinted
  with query params for content-script priming
- side panel path:
  open Vinted create listing, open the extension side panel, click `Fill this`
  on one ready app item, review the page, then submit manually on Vinted
- the extension service worker fetches `/api/drafts/:draftId/vinted-handoff`
- the extension service worker also fetches the draft images from the app and
  relays them to the content script as prepared upload files
- image fetches use the app's Vinted upload variant, which converts decodable
  images to JPEG and compresses them under Vinted's 9 MB limit
- image relay uses smaller per-image messages so larger drafts do not hit
  Chrome's extension message size cap
- the content script fills the page
- the service worker posts the fill result back to `/api/drafts/:draftId/vinted-fill-result`

Important:

- the extension now reads drafted stock items from the local app
- items still need a linked draft before the extension can fill them
- incomplete drafted items stay visible with their missing fields

## Current scope

- supported flow: create-listing page
- supported fields: title, description, brand, size, condition, color, material, images
- manual fields for now: price and category
- supported PT later fields:
  - live category suggestions, with saved category path preferred when present
  - package size
  - AI-photo checkbox
  - shirt measurements
- images upload before field fill so Vinted can generate category suggestions
- side panel can save the current Vinted category back to the loaded app draft
- side panel exposes the same drafted-stock queue and per-item `Fill this` action
- later fields now come from `listing.profile`, not only flat metadata
- app tracks `handed off`, `filled on Vinted`, `needs manual fix`, and `fill failed`
- side panel exposes page diagnostics and last fill diagnostics for selector debugging
- manual final submit remains required
- no iframe is used; Vinted stays in the main tab and the extension is only the assistant panel

## Debug workflow

- use the side panel `Page diagnostics` block when the page is unsupported or not ready
- use the side panel `Last fill diagnostics` block when a field fill partially fails
- use the app draft `Selector diagnostics` block to compare the latest persisted callback result
- use [docs/34-vinted-extension-dom-smoke-test.md](../docs/34-vinted-extension-dom-smoke-test.md) as the repeatable repair checklist
- use [docs/39-vinted-dynamic-fields-research.md](../docs/39-vinted-dynamic-fields-research.md),
  [docs/40-vinted-dynamic-field-reference-pt.md](../docs/40-vinted-dynamic-field-reference-pt.md),
  and [docs/41-vinted-dynamic-fields-rollout.md](../docs/41-vinted-dynamic-fields-rollout.md)
  for the schema-driven later-field model
- use [docs/archive/35-vinted-extension-handoff-research-2026-05-03.md](../docs/archive/35-vinted-extension-handoff-research-2026-05-03.md),
  [docs/archive/36-vinted-extension-recommended-bridge-architecture.md](../docs/archive/36-vinted-extension-recommended-bridge-architecture.md),
  and [docs/archive/37-vinted-extension-message-reference.md](../docs/archive/37-vinted-extension-message-reference.md)
  for the direct-bridge protocol and state model

## Out of scope for this MVP

- edit-listing support
- unattended publish
- background retries
- multi-market selector abstraction
- buyer messaging or repost automation
