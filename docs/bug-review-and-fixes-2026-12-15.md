# Auto Sales (vintedauto) — Bug Review and Fixes

Date: 2026-12-15
Project: `C:/Users/gonca/Documents/ChatGPT/Sales_Studio/vintedauto`

This document lists the bugs found in the code review, the fixes made, and the checks that were run.

## 1. Summary

| # | Bug | Status |
|---|-----|--------|
| 1 | Listing prompt test was out of date and failed | Fixed |
| 2 | Image selection returned `undefined` when max images was 1 | Fixed |
| 3 | Adding photos to an existing product lost unsaved edits | Fixed |
| 4 | A pending listing save could stay blocked forever | Fixed |
| 5 | A late storage error could overwrite a successful fill result | Fixed |
| 6 | Extension UI browser test failed once at the side panel | Not a product bug; test is flaky |
| 7 | A stale running generation job blocks the item forever | Fixed (second review) |
| 8 | Watcher can import the same photos twice | Fixed (second review) |
| 9 | Backup import does not check file hashes or ZIP size | Fixed (second review) |
| 10 | Check Stock save throws away edited title and description | Fixed (second review) |

## 2. Bugs and fixes

### Bug 1 — Listing prompt test fails

- **Where:** `tests/listing-generation-prompt.test.ts`
- **Cause:** Commit `b748404` changed the listing prompt to "3-5 sentences maximum" and "5-7 relevant hashtags". The test still expected "Description: Vinted-ready copy" and "7-12 relevant hashtags".
- **Effect:** `pnpm test` failed with 1 of 78 tests failing.
- **Fix:** Updated the test to match the current prompt. Added regression tests for image selection.
- **Verification:** `pnpm test` now passes 81 of 81 tests.

### Bug 2 — Image selection breaks when the limit is 1

- **Where:** `lib/ai/listing-generation-shared.ts`, `selectRepresentativeImages`
- **Cause:** The function divided by `limit - 1`. With `limit = 1` and 2 or more images, it added `NaN` to the index set and returned `[undefined]`.
- **Effect:** The settings page allows "Max images per listing" = 1 (min 1, max 8). After that, every generation with 2 or more photos fails for OpenAI, Anthropic, Ollama and Local CLI, because the code reads fields from `undefined`.
- **Fix:** Clamp the count to a safe range. Return the first image when the count is 1. Handle empty input and non-finite limits.
- **Verification:** Added tests in `tests/listing-generation-prompt.test.ts`:
  - limit 1 with 3 images returns the first image;
  - limit covering all images returns all images;
  - limit 2 and 3 spread the selection correctly.
  All pass.

### Bug 3 — Unsaved edits are lost when adding photos to an existing product

- **Where:** `extension/ui/src/store/studio.tsx`, `openPrepared`
- **Cause:** The code copied the earlier form, then overwrote `categoryId`, `quantity`, `price` and `notes` with the old Notion values. `name`, `title` and `description` were kept.
- **Effect:** Path: select a Notion product, edit price/quantity/category/notes in the quick panel, click "Open full details", click "Choose photos for this product", pick photos. The four fields went back to the old Notion values.
- **Fix:** Build the form from the target product first, then apply the earlier form values for all editable fields when it exists, including name, title, description, category, quantity, price and notes. Only the destination is forced to the existing page.
- **Verification:** Extension UI type check, build, and browser UI test pass. The browser test covers prepared photos, explicit link and preserved workflow state.

### Bug 4 — A pending listing save can stay blocked forever

- **Where:** `extension/studio-notion.js`; UIs in `extension/ui/src/views/SidePanel.tsx`, `extension/ui/src/views/Workspace.tsx`, `extension/ui/src/store/studio.tsx`, `extension/studio-inbox.js`, `extension/inventory-legacy.html`, `extension/legacy-sidepanel.html`, `extension/popup.js`; server in `app/api/vinted/inbox-stock/route.ts`
- **Cause:**
  - `saveLocked` only clears `pending` when Notion rejects the request. A network error leaves `pending` in place.
  - For a failure before any write (stage `inspect`), `recover` always failed with "The managed listing has not appeared yet".
  - For a create request that never reached Notion, `recover` always failed with "The previous create is still unconfirmed… A second page will not be created".
  - The UIs only offered "Check saved listing". There was no way to clear the pending state.
- **Effect:** One read error or offline moment could block an item permanently.
- **Fix:**
  - `recoverLocked`: when the stage is `inspect` and no managed block exists, clear `pending`. No write happens before `inspect` finishes, so this is safe.
  - Added `discardPending(id)` to `studio-notion.js`. It clears `pending` only if the operation id still matches. It takes the same lock order as recovery.
  - Added a "Discard pending save" button with a short warning in the new side panel, the workspace pending state, and the legacy workspace (`studio-inbox.js` + `inventory-legacy.html`). The warning says to use it only after checking Notion.
  - Added a `save:discard` action in `studio.tsx`. For metadata-only pending saves it calls `acceptMetadata`; for listing saves it calls `discardPending`.
  - `save:recover` now shows "No listing was saved in Notion… Save again to retry" when the pending state was cleared without a confirmed save.
  - Server inbox flow: added the `discard` action to `POST /api/vinted/inbox-stock`. It clears `notionStockAttempt` for a draft of that Inbox group when no Notion page is linked. Added a "Discard pending save" button to the legacy side panel Notion queue (`legacy-sidepanel.html` + `popup.js`).
- **Verification:** Extension UI type check, build and browser UI test pass. Extension logic tests pass. The server route compiles and lints cleanly.

### Bug 5 — A late storage error could overwrite a successful fill result

- **Where:** `extension/service-worker.js`, `standaloneFill`
- **Cause:** `store.finishFill(attempt, result)` was called inside the `try` block. If that IndexedDB save threw after the page was already filled, the `catch` block called `finishFill` again with a failure result.
- **Effect:** A fill that worked on Vinted could be recorded as failed.
- **Fix:** Clear `attempt` right before calling `finishFill` with the real result. A failure in `finishFill` now goes to the error path without writing a failure result. The draft keeps `fillAttempt = started`, so the fill stays locked until the user resets it.
- **Verification:** Extension logic tests and browser UI test pass.

### Bug 6 — Extension UI browser test failed once (not a product bug)

- **Where:** `tests/extension-ui-browser.cjs`
- **Observation:** The first run failed at the side panel step with `Missing UI target [role=option] Browser UI listing`. The option existed, then disappeared or had zero size at click time. The failure screenshot showed the panel rendered correctly.
- **Follow-up:** The test passed on the next two runs, including after the fixes. This is test timing. No product change was made for it.

## 2b. Second review — additional bugs fixed

### Bug 7 — A stale running generation job blocks the item forever

- **Where:** `lib/listing-generation-jobs.ts`
- **Cause:** Jobs are saved as `running`. They become `done` or `failed` only in the same request. If the server stops or restarts during a generation, the job stays `running`. `findActiveListingGenerationJob` then finds that old job, so the item or draft cannot start a new generation.
- **Fix:** `expireStaleListingGenerationJobs` marks any `running` job older than 30 minutes as `failed` with the error "Generation stopped before it finished. Start it again." This runs when the job store is read or changed. Fresh running jobs are kept.
- **Verification:** New tests in `tests/listing-generation-jobs.test.ts`:
  - a stale running job becomes failed, and a fresh running job stays running;
  - a stale job in the store does not count as active, and a new job can be created.

### Bug 8 — Watcher can import the same photos twice

- **Where:** `lib/watcher/inbox-watcher.ts`, `importLooseAndGroupedFiles`
- **Cause:** New files were uploaded to disk first. The processed fingerprints were saved to the watcher state only at the end, after grouping. If grouping or the save failed, the next scan saw the same files as new and imported them again. Uploaded files could also stay on disk with no record.
- **Fix:**
  - Save the processed fingerprints right after `attachPhotoAssets`, before grouping. A failed grouping no longer causes a second import.
  - Remove uploaded photo files when the upload loop or `attachPhotoAssets` fails.
- **Verification:** New test in `tests/inbox-watcher-import.test.ts`: a scan with a failing grouping step rejects, saves the fingerprints, and keeps one photo asset. A second scan imports 0 files and still has one photo asset.

### Bug 9 — Backup import does not check file hashes, ZIP checksums or size

- **Where:** `lib/data-portability/database-archive.ts`, `lib/data-portability/zip-archive.ts`
- **Cause:** The export writes a SHA-256 hash for each file, but import never compared the hashes. `readZipEntries` did not check the CRC32 of ZIP entries and had no limit on unpacked size.
- **Fix:**
  - `validateDatabaseArchive` now checks each file in `export-manifest.json` against its SHA-256 hash. It also reports a missing file, a duplicate file entry, an invalid file list, and files in the archive that are not in the manifest.
  - `readZipEntries` now checks the CRC32 of every entry. It also rejects entries above the size limit (default 256 MB per entry, 1 GB total), with options to set smaller limits.
- **Verification:** New tests in `tests/database-portability.test.ts`:
  - an archive with changed file content fails with a checksum mismatch;
  - an archive with an extra file fails as unlisted;
  - a ZIP entry with a flipped byte fails the CRC32 check;
  - an entry above `maxEntryBytes` is rejected.

### Bug 10 — Check Stock save throws away edited title and description

- **Where:** `app/api/vinted/inbox-stock/route.ts`, `save()`
- **Cause:** When a pending Stock attempt existed, `save()` only searched for the created page and linked it. It ignored `title` and `description` in the request.
- **Fix:** When the page is found, `save()` also applies a submitted `title` and `description` in the same update. It validates them with the same rules as a normal save. If they are absent, the old copy stays.
- **Verification:** The Inbox pilot test in `tests/notion-stock-pilot.test.ts` now sends a new title and description on the recovery call. It checks that the page is linked and that the saved copy has the new values.

### Open items (not fixed in this pass)

- Watched-folder source file moves use `Promise.all`. A partial move can leave the folders and the database out of sync.
- `extension/studio-notion.js` `findManaged` can throw a type error if a Notion code block holds JSON `null`.

## 3. Files changed

- `lib/ai/listing-generation-shared.ts`
- `tests/listing-generation-prompt.test.ts`
- `extension/service-worker.js`
- `extension/studio-notion.js`
- `extension/studio-inbox.js`
- `extension/inventory-legacy.html`
- `extension/legacy-sidepanel.html`
- `extension/popup.js`
- `extension/ui/src/store/studio.tsx`
- `extension/ui/src/services.ts`
- `extension/ui/src/views/SidePanel.tsx`
- `extension/ui/src/views/Workspace.tsx`
- `app/api/vinted/inbox-stock/route.ts`
- `lib/listing-generation-jobs.ts`
- `lib/watcher/inbox-watcher.ts`
- `lib/data-portability/zip-archive.ts`
- `lib/data-portability/database-archive.ts`
- `tests/listing-generation-jobs.test.ts`
- `tests/database-portability.test.ts`
- `tests/inbox-watcher-import.test.ts`
- `tests/notion-stock-pilot.test.ts`
- `docs/bug-review-and-fixes-2026-12-15.md` (this file)

The extension UI bundle in `extension/ui/dist` was rebuilt.

## 4. Checks run after the fixes

| Check | Result |
|-------|--------|
| `pnpm test` | Pass — 88 tests, 88 pass, 0 fail (after second review fixes) |
| `npx eslint .` | Pass |
| `pnpm typecheck` | Pass |
| Extension UI `tsc --noEmit` | Pass |
| Extension UI `vite build` | Pass |
| `tests/extension-metadata.cjs` | Pass |
| `tests/extension-connection.cjs` | Pass |
| `tests/extension-photo-sources.cjs` | Pass |
| `tests/extension-quick-save.cjs` | Pass |
| `tests/extension-recovery-race.cjs` | Pass |
| `tests/extension-ui-browser.cjs` | Pass (all 6 stages) |

`pnpm build` passed before these fixes. It was not repeated after them. The changed server file only touches the inbox-stock API route. Type check and lint pass for it.

## 5. Not verified / risks

- No live Notion, Vinted or AI provider calls were made. All tests use local or synthetic data.
- The new "Discard pending save" buttons were checked by type check, lint and the existing browser test, which does not click them. A manual click in Chrome was not done.
- Discarding an inbox pending save does not check Notion. If the create request did reach Notion, an orphaned Notion page can stay in `Preparar`. The button label tells the user to check Notion first. If the page exists, the user can find it by its marker or product name.
- The new side panel button assumes `SalesStudioNotion.discardPending` exists in the loaded `studio-notion.js`. Reload the unpacked extension after updating.
- The fixes and this document are committed locally on the current branch. Nothing was pushed.
- A real generation that runs longer than 30 minutes is treated as stale. It is marked failed and a new job can start while the old one is still running. Provider timeouts should stop most runs before 30 minutes.
- The new archive file list check means older hand-made archives without `export-manifest.json` `files` are rejected on import. Exports made by this app include the list.
