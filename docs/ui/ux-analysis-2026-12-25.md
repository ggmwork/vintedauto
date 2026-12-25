# Sales Studio: how it works for the seller, and what to improve

Date: 2026-12-25. Based on commit `1a76e0f`, tested with fake data in Chrome.
This is the simple overview. Proof and code lines are in [ui-review-2026-12-25.md](ui-review-2026-12-25.md) (U)
and [extension-known-issues.md](../extension-known-issues.md) (B, M).

## In short

The base is good: the app is calm, keeps your edits, and never publishes for you. Three things hold it back:

1. **It does not guide you.** After each step, you must know where to go next.
2. **It does not tell you enough.** Some errors are hidden, and good and bad news look the same.
3. **It is slow to look through.** With 92 products you see 3 full cards on a 1440 x 900 window.

## The screens

| Screen | What it is for | Works well | Main problem |
|---|---|---|---|
| Inventory | Find a product | Search and filters work together | Few products visible, and closing one jumps to the top |
| Details panel | Fix name, price, quantity | Quick, stays beside the list | Notes cannot be edited there |
| Photos | Choose photos for a product | Never changes your source files | Does not say which product, and hides errors |
| Full editor | Write the listing and save | Shows what is missing | Save is at the bottom of a long page |
| Side panel | Fill the Vinted form | Explains why Fill is disabled | May start on the wrong listing |
| Settings | Connect Notion and photos | Short and clear layout | Technical words |

## The daily journey today

| Step | What you do | How it feels | Why |
|---|---|---|---|
| 1. Find | Scroll or search the inventory | Slow | Big empty cards, sold items mixed in (U5, M7) |
| 2. Photos | Go to another page, pick source, folder and photos | Hard | You find the folder yourself, and the product name is not shown (U3, M6) |
| 3. Text | Write title and description by hand | Normal | No help from the product data already in Notion (M9) |
| 4. Save | Scroll to the end, press Save | Uncertain | Product fields need an extra tick box, and messages are small (B2, U9, U11) |
| 5. Fill | Open the side panel, find the listing again, fill | Broken in two | Nothing in the editor leads to Vinted (U8, U10) |
| 6. Finish | Type price, category and size on Vinted | Slow | Only photos, title and description are filled (M1) |
| 7. Sold | Open Notion and change the status | Outside the app | There is no button for it (M2, M3) |

Steps 1 to 5 take about 16 clicks, plus one for each photo.

## The flows

The same flows in depth, with every step and what can go wrong, are in
[ux-flows-2026-12-25.md](ux-flows-2026-12-25.md).

Each flow shows what happens **today** and how it would work **after** the improvements.
Words in quotes are the buttons on screen. **(!)** marks a place where the flow breaks or confuses.

### Flow 1. First setup
**Today**
1. Open Sales Studio. It says "Could not reach Notion", even though nothing is set up yet **(!)** U19
2. "Connection settings" > type the Stock data source ID and the token > "Save connection"
3. "Connect photo folder" > choose the Vendas_Online folder
4. Go back to Inventory

**After:** the first screen says "Connect Notion to start" and leads to steps 2 and 3.

### Flow 2. List a product that is already in Notion (the main flow)
**Today**
1. Inventory > find the product > click it > the details panel opens
2. "Open full details" > scroll to Photos > "Choose photos for this product"
   - Only works for "Preparar" products. For others the button is gray, with no reason **(!)** M5
3. Photos page > choose source > choose folder > tick photos. The product name is not shown **(!)** U3
4. Scroll back up > "Prepare selected photos" > the editor opens again
5. Write the Vinted title and description > put the photos in order
6. Scroll to the end > tick the box if product fields changed **(!)** B2 > "Save listing to Notion"
7. The message says it was saved. Nothing says where to go next **(!)** U8
8. Continue with Flow 4

**After:** open product > "Choose photos" (right folder already open) > tick > write the text > "Save" >
"Fill on Vinted".

### Flow 3. Create a new product from photos
**Today**
1. "New product" > the Photos page opens
2. Choose source > choose folder > tick photos > "Prepare selected photos"
3. The editor opens. Check the name, then add category, quantity and price
4. Write the title and description
5. "Save destination" says "A new Stock item" > "Save listing to Notion"
6. The product is created in Notion as "Preparar". Until then it is an extra card in the inventory,
   sometimes with no name **(!)** U15

**After:** the same steps, but the unfinished product is labelled "Not in Notion yet".

### Flow 4. Fill the Vinted form
**Today**
1. Click the Sales Studio icon in the browser > the side panel opens
2. Choose the listing again. It may start on another one **(!)** U10
3. "Open Vinted" (or choose a tab that is already open) > "Fill saved listing"
4. The panel says a fill "was already attempted", even when it worked **(!)** B8
5. On Vinted: type price, category, brand, size, condition and colour by hand **(!)** M1
6. Check everything and publish by hand

**After:** the panel opens on the right listing, says "Filled: photos, title, description, price", and lists what
is left to do. You still publish by hand.

### Flow 5. Quick change of name, category, quantity or price
**Today**
1. Click the product > change the value > "Save changes" > "Product details saved to Notion."
2. Close the panel > the list jumps back to the top **(!)** U4

**After:** the same, but the list stays where it was. Notes can be changed here too (U6).

### Flow 6. A product is published or sold
**Today:** open Notion > find the product > change the status there **(!)** M2, M3

**After:** click the product > "Mark as published" or "Mark as sold".

### Flow 7. A save was not confirmed
**Today**
1. The connection fails during a save > the product is locked and marked "Pending"
2. Press "Check saved listing"
   - Notion has it > "Save confirmed."
   - Not found yet > check again later, or look in Notion yourself
3. If Notion has nothing > "Discard pending save" > save again
   - The save now creates a second product, not the one you chose **(!)** U1

**After:** the same buttons, but the chosen product is kept and the screen says what happened.

### Flow 8. The product was changed in Notion while you were editing
**Today**
1. You save > "This item changed in another editor"
2. "Reload saved version" (you lose your edits) or "Keep my edits" (you replace the Notion values)
   - The two values are not shown side by side **(!)** U7

**After:** the screen shows both, for example "Price: Notion 99, yours 12", and you choose.

### Flow 9. The photo folder cannot be read
**Today**
- Access was lost > Photos shows a message > "Restore folder access" > continue. This works well.
- A photo cannot be read > "Prepare" stays on "Preparing 1 / 1" and shows no error **(!)** U2

**After:** the page says which photo failed and what to do.

## What to improve

### First: make it safe and honest
Small changes. They protect your data and your trust.

- No duplicate product after a failed save (U1).
- Always show when a photo or a save fails (U2, B1, B7).
- Save what was typed, without an extra tick box (B2).
- Before replacing a value that changed in Notion, show both values (U7).
- Make errors clearly different from success, still in black, white and gray (U9).

### Second: make it guide you
Small to medium changes. They remove most of the "what now?" moments.

- Keep your place in the list when you close a product (U4).
- On Photos, show "Choosing photos for: [product]" (U3).
- After saving, show one clear button: "Fill on Vinted". It opens the side panel on that listing (U8, U10).
- Keep Save visible at the top of the editor (U11).
- Use simple words, for example "Unfinished items" and not "Cached working items" (U16).

### Third: make it fast
Bigger changes. They save the most time each day.

- Small cards or a list for products without photos, and sold items hidden at first (U5, M7).
- Suggest the photo folder for the product (M6).
- Fill the price on Vinted, then category, brand, size, condition and colour (M1).
- "Mark as published" and "Mark as sold" buttons (M2, M3).

## The journey after these changes

1. Open the product. The list shows what still needs work.
2. Press "Choose photos". The right folder is already open. Tick the photos.
3. Write the title and description. Press Save, always visible.
4. Press "Fill on Vinted", open the Vinted page, fill, check it and publish by hand.
5. Press "Mark as published". Later, "Mark as sold".

Estimate for the same part (steps 1 to 5 of today): about 9 clicks and not 16, plus one for each photo.
The final publish always stays in your hands.

## Decisions for you

1. Products without photos: small cards, or a list with one line each? Suggested: small cards, because the
   look stays the same when photos are added.
2. What should the inventory show first? Suggested: everything except "Vendido".
3. Is there one photo folder per product? Folder suggestions depend on this.

## Limits of this analysis

It comes from using the extension with fake data and reading the code. Nobody watched you work, and the real
Notion data, live Vinted and Edge were not tested. Some problems may already be fixed in work done after
commit `1a76e0f`.
