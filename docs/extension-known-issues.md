# Sales Studio: what is not working

Date: 2026-12-25. Code checked: commit `1a76e0f`. Scope: the extension in `extension/` only.
B1 to B4, B13 and T1 are fixed in the commit after `1a76e0f` (2026-12-25), after review. The text of each
bug describes `1a76e0f`, before the fix. Not tested yet with real Notion, real Vinted or Edge.

**How sure**
- **Proved:** reproduced with the real code and fake data.
- **In code:** clear from reading the code, not reproduced.

Nothing here was tested on the live Vinted site or on the real Notion data.

## Summary

| ID | Problem | Severity | How sure | Status |
|---|---|---|---|---|
| B1 | The panel can say "filled" when nothing was filled | High | Proved | Fixed |
| B2 | Product edits in the full editor are lost on save | High | Proved | Fixed and reviewed. Rare two-page cases left: B15, B17 to B20 |
| B3 | "Discard pending save" cannot work in the side panel | High | Proved | Fixed |
| B4 | Clicks do nothing while photos are being indexed | High | Proved | Fixed |
| B5 | The side panel does not notice new Vinted tabs or saves | Medium | Proved for tabs, in code for saves | Open |
| B6 | Untouched products say "Unsaved local changes" | Medium | Proved | Open |
| B7 | Some errors show the wrong reason, or nothing | High | Proved for the wrong reason, in code for nothing | Open |
| B8 | After a good fill, the panel says a fill "was already attempted" | Medium | Proved | Partly fixed |
| B9 | Search needs exact accents | Low | Proved | Open |
| B10 | A Notion code block holding `null` breaks saving that product | Low | Proved for the crash line only | Open |
| B11 | "Discard changes" in the full editor does not ask first | Low | In code | Open |
| B12 | The full editor footer shows the old price while you edit | Low | In code | Open |
| B13 | "Save working copy" forgets the existing product you chose | High | Reported by Coding | Fixed and reviewed |
| B14 | Typed listing text can be replaced when you link another item's listing | Low | Reported by Coding, not checked | Open |
| B15 | Two pages create and edit the same new item: the second page loses its text | Low | Proved | Open |
| B16 | Choosing "New" after an existing product keeps that product's copied values | Low | Proved | Open |
| B17 | Two pages: a discarded price can come back, and a later save can send it | Medium, very rare | Proved, new with the B2 fix | Open |
| B18 | Two pages: a refresh can lose typed text without a message | Medium, rare | Proved | Open |
| B19 | Two pages: "Keep my edits" can put an old title over a new one | Low | Proved | Open |
| B20 | Two pages: a typed value equal to the other page's old value is dropped | Low | Proved | Open |
| T1 | The side panel browser test fails sometimes | Test only | Proved | Fixed |

## Bugs

### B1. The panel can say "filled" when nothing was filled
- **What happens:** if the Vinted page is not recognised during the fill, or the page script stops
  with an error, the panel reports "Filled the supported Vinted listing page."
- **Why:** the page answers with status `failure` and a message, but no list of failed fields.
  `mergeFillResults` drops the status and the message. `finalizeFillResult` then sees no failed
  fields and calls it a success. No answer at all from the page also counts as success.
- **Where:** `extension/service-worker.js:305` and `:332`.
- **Proof:** the real functions, given a page failure, returned `success`. Not seen on live Vinted.
- **Fix idea:** keep the failure and its message. Success needs title, description and photos filled.

### B2. Product edits in the full editor are lost on save
- **What happens:** change the price, press "Save listing to Notion", and it says saved. The old price
  comes back and Notion is not changed. Name, category, quantity and notes use the same code.
- **Why:** these fields are only sent when the box "Also update the changed product fields in Notion"
  is ticked. It starts unticked. After the save, the typed values are cleared.
- **Where:** `extension/ui/src/store/studio.tsx:53` and `:241`.
- **Proof:** typed 21, saved, the field went back to 0 and Notion kept 0.
- **Applies to:** products that already have a Notion page.
- **Fix idea:** always save changed fields, or keep the edits and say clearly they were not saved.

### B3. "Discard pending save" cannot work in the side panel
- **What happens:** the button always fails, so a stuck save can only be cleared in the workspace.
- **Why:** it needs `SalesStudioNotion`, but `sidepanel.html` does not load `studio-notion.js`.
- **Where:** `extension/sidepanel.html`, `extension/ui/src/views/SidePanel.tsx:123`.
- **Proof:** `SalesStudioNotion` is `undefined` in the real side panel page.

### B4. Clicks do nothing while photos are being indexed
- **What happens:** after opening Sales Studio, products are visible but cannot be opened until the
  whole photo folder is read. No message explains it. A large folder on drive H: makes it longer.
- **Why:** loading the inventory and indexing photos are one task, and the task blocks other actions.
- **Where:** `extension/ui/src/store/studio.tsx:183`, `extension/ui/src/views/Workspace.tsx:50`.
- **Proof:** with indexing slowed to 4 seconds, a click on a product was ignored and no message was
  shown. The same click worked after indexing.

### B5. The side panel does not notice new Vinted tabs or saves
- **What happens:** open a Vinted tab yourself, or save a listing in the workspace, and an open side
  panel does not show it. There is no refresh button. You must reopen the panel.
- **Why:** the panel reads its data once, when it opens. "Open Vinted" in the panel does refresh tabs.
- **Where:** `extension/ui/src/store/studio.tsx`, the load effect near line 183.
- **Proof:** with a second Vinted tab open, the panel still knew 1. After reopening it knew 2.

### B6. Untouched products say "Unsaved local changes"
- **What happens:** a product with no saved listing shows the warning before you change anything. The
  full editor uses the same rule for its "Unsaved" label.
- **Why:** "no listing saved yet" is treated the same as "has unsaved changes".
- **Where:** `extension/ui/src/lib/model.ts:109`, `extension/ui/src/views/Workspace.tsx:590`.

### B7. Some errors show the wrong reason, or nothing
- **What happens:** any error with the word "changed" becomes "This item changed in another editor".
  Two real examples hidden this way: "Managed listing blocks were changed. Review the page before
  saving." and "The source folder changed. Refresh the index and choose it again."
- **Also:** the Photos page only shows errors of type `failed`, so the second one shows nothing there.
- **Where:** `extension/ui/src/store/studio.tsx:166`, `extension/ui/src/views/PhotosView.tsx:77`.

### B8. After a good fill, the panel says a fill "was already attempted"
- **What happens:** the success message is replaced at once by "A fill was already attempted. Check
  the Vinted page before allowing another fill."
- **Why:** the panel reloads after the fill, and the reload writes its own message.
- **Where:** `extension/ui/src/views/SidePanel.tsx:45`, `extension/ui/src/store/studio.tsx:62`.
- **Proof:** seen in the test screenshot after a successful fill.

### B9. Search needs exact accents
- **What happens:** "calcas" does not find "Calças".
- **Where:** `extension/ui/src/lib/model.ts:68`.

### B10. A Notion code block holding `null` breaks saving that product
- **What happens:** if a code block inside a "Listing for Vinted" section contains only `null`, the
  check stops with a technical error. Unlikely, but it blocks saving and recovery for that product.
- **Where:** `extension/studio-notion.js:264`. Also listed in the bug review of 2026-12-15.

### B11. "Discard changes" in the full editor does not ask first
- **What happens:** one click removes all unsaved edits. Elsewhere, leaving edits shows a question.
- **Where:** `extension/ui/src/views/FullEditor.tsx:243`.

### B12. The full editor footer shows the old price while you edit
- **Where:** `extension/ui/src/views/FullEditor.tsx:240`. It shows the saved price, not the typed one.

### B13. "Save working copy" forgets the existing product you chose
- **What happens:** choose an existing product for new photos, press "Save working copy", then save the
  full listing. It creates a new product in Notion, so you get a duplicate.
- **Where:** `extension/ui/src/store/studio.tsx`, the save function. Not reproduced yet.

### B14. Typed listing text can be replaced when you link another item's listing
- **What happens:** listing text typed on a product without photos is lost when another item's
  listing is linked to that product. Rare.
- **Where:** `extension/ui/src/store/studio.tsx`, the save function. Not reproduced yet.

### B15. Two pages create and edit the same new item
- **What happens:** page A creates the product and types more. Page B then saves its own typed text.
  B's text is replaced by A's, and the message says "review your edits".
- **Where:** `extension/ui/src/store/studio.tsx`, `linkEditOf` and `task`. Found by the third review.

### B16. Choosing "New" keeps copied values
- **What happens:** link to a product, press "Save working copy", then choose New. The first product's
  values stay and go into the new product. They are visible on screen.
- **Where:** `extension/ui/src/store/studio.tsx`, `leaveProduct`. Found by the third review.

### B17 to B20. The same product open in two pages
All in `extension/ui/src/store/studio.tsx`. Reproduced by the fourth review with fake data. They are avoided
by keeping each product open in one page only. A full fix needs an identity for each stored edit.
- **B17:** B types price 21. A opens the product, discards the price, types a note and discards it too.
  B refreshes, then A refreshes. The price is back in A as unsaved, with no explanation. If A then types a
  title and saves, 21 replaces 10 in Notion without a conflict message. `1a76e0f` does not do this.
  Fix idea, not tested: the empty record remembers earlier discarded values, not only the last ones.
- **B18:** both pages have typed text. B refreshes before saving and loses its text without a message.
  It also happens after A saved the working copy of a new item, or linked it while A's price still waits.
  Also in `1a76e0f`.
- **B19:** A saves a new title. B saves without a refresh, gets the conflict message, chooses "Keep my
  edits" and saves again. B's old title replaces A's new one. Also in `1a76e0f`.
- **B20:** A shows an old price of 10. Notion changes to 40. B types 10. A saves only a title. B refreshes
  and its 10 is gone without a message. Same loss in `1a76e0f`.

### T1. The side panel browser test fails sometimes
- **Not a product bug.** `tests/extension-ui-browser.cjs` picks a listing before the panel has loaded.
  When it waits for loading to finish, the whole test passes, including the Vinted fill.
- **Correction:** this replaces the "flaky" note in Bug 6 of the review of 2026-12-15.

## Problems found in the UI review

The Design session found more problems, U1 and up, in [ui/ui-review-2026-12-25.md](./ui/ui-review-2026-12-25.md).
The most serious are U1 (duplicate product after "Discard pending save", which the
Reviewer says is fixed together with B2) and U2 (photo errors are hidden, a worse case of B7).

## Missing features

These were never built. They are gaps in the daily work, not bugs.

| ID | Missing | Today |
|---|---|---|
| M1 | Price, category, brand, size, condition and colour on Vinted | Only photos, title and description are filled. The rest is typed by hand (`extension/service-worker.js:815`) |
| M2 | Change a product to "Publicado" or "Vendido" | Must be done in Notion |
| M3 | Set quantity to 0 for a sold item | Quantity must be 1 or more, or empty |
| M4 | Remove a photo, or add one later | Photos can only be reordered |
| M5 | Link photos to a product that is not "Preparar" | The button is disabled with no explanation |
| M6 | Photo suggestions for a product | You must find the folder yourself |
| M7 | Sorting, and hiding sold items by default | Items appear in Notion's order |
| M8 | A link to the product's Notion page | The "..." menu only has "Open details" |
| M9 | AI for title, description and price | Text is written by hand. The user must choose: API key or no AI |
| M10 | Delete old working items and their stored photos | They stay in browser storage |

## Old code still inside the extension

- About 2,700 lines in 8 files belong to the old screens: `content-script.js`, `sidepanel.js`,
  `inventory.js`, `popup.html`, `popup.js`, `legacy-sidepanel.html`, `studio-inbox.js` and
  `inventory-legacy.html`. Nothing loads the first two, or `popup.html`.
- `service-worker.js` still holds the connection to the old desktop app.
- `manifest.json:10` and `:24` still allow contact with `localhost`, which only the old app needs.

Ask the user before deleting any of these files.

## Not checked

- The live Vinted page: whether title, description and photos still fill there today.
- Saves to the real Notion database.
- Speed with the real photo folder on drive H:.
- Any limit Vinted has on the number of photos.
- Edge itself. The tests ran in Chrome. The user's Edge shows the inventory correctly.

## Suggested order

1. B2: fix the second review's findings, review, then commit with B1, B3, B4, B13 and T1.
2. U2 (with B7), U3 and U4, then B5 to B12 and B14.
3. M1 with price first, then M2, M4, M7 and M8.
4. The other missing features, then the old code.

B1, B2, B3 and B10 touch Notion saves or the Vinted fill. They need level 3 checks and a Reviewer.
