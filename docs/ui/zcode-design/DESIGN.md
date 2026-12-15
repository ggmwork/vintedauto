# Sales Studio design specification

## Purpose

A seller browses products visually, makes small corrections beside the inventory,
opens a full editor when needed, and transfers a reviewed listing to Vinted.
Notion is the authoritative inventory database in the proposed integration.
This deliverable is an isolated, interactive design prototype with fictional data.

## Reference decisions

The furniture reference supplies the left icon rail, a persistent selected-product
panel on wide screens, and the quiet surface treatment. The clothing reference
supplies the denser product browsing rhythm and concise card metadata. Product
photos carry the visual hierarchy. Search and editing actions stay near the work.

The workspace occupies a full extension-owned tab. The compact Chrome side panel
is a second surface for selecting a saved listing and filling a Vinted tab.

## Visual tokens

Approved on 22 November 2026 with the user's final palette correction. The UI
uses black, white and neutral gray. Product photography retains its color.
Status uses icons and explicit labels, including in failure and recovery states.

| Role | Token or treatment |
| --- | --- |
| Page | `#f7f7f7` |
| Panels | `#ffffff` |
| Main text and primary action | `#171717` |
| Secondary text | `#606060` |
| Borders | `#dedede`, with stronger `#8a8a8a` input boundaries |
| Hover and selected surfaces | `#eeeeee` and `#eaeaea` |
| Primary action text | `#ffffff` |
| Status | Dark gray text, neutral gray backgrounds, explicit icons and labels |
| Focus | 2 pixel black outline, 2 pixel offset |
| Typography | Segoe UI / system sans, 16 pixel root, 14 pixel controls |
| Spacing | Tailwind's 4 pixel scale, 16 pixel card gaps, 20 pixel page padding |
| Shape | 8 pixel controls, 12 pixel cards, 16 pixel detail panels |

The same tokens apply to the full workspace and compact Chrome companion.

## Screens

### Inventory

The icon rail contains Inventory, Photos and Settings, each with a tooltip and an
accessible name. The header contains Inventory and New product. Search, status
and category filters compose together and provide an active count and Clear filters.
Search matches product names and category display names.

Cards show the main image, name, actual fixture status, category, price and photo
count. Missing photos have a deliberate labelled state. An unset price displays
an em dash. Selecting a card opens that item's detail panel. Card selection and
the action menu are separate controls.

At wide widths, details sit in a sticky panel beside the grid. The panel shows the
product image and editable name, category, quantity and price, then save feedback
and Open full details. Metadata-only edits work for the item without photos.

### Full details

The full editor is a full-page Base UI dialog with keyboard focus management.
Sections contain product fields, listing text, ordered photos, destination and
validation. Move earlier, Move later and Set as main photo are keyboard-operable.
The first photo determines the card image.

Returning keeps the working form, selected item and filters. Closing details or
switching items with unsaved form changes presents Save and continue, Discard
changes and Keep editing. Save and continue changes selection after a successful
save. A failed save keeps the decision and the entered values available.

### Photos and New product

Photos shows the connected parent folder, explicit folder selection, supported and
unsupported files, selected count, optional archive browsing and cached working
items. Selecting supported photos opens a review step. Creating a working item
assigns a stable local ID and opens full details. Its Notion destination starts as
New item. A Notion page ID is assigned by the simulated explicit save or recovery.

Local identity and Notion identity are separate. Photo associations use explicit
IDs. Folder names and product names cannot create a match.

### Settings

Notion and photo-folder connections have separate sections. The token is represented
as saved or forgotten on the device. All displayed identifiers and connection
operations are fictional. The photo section provides repair feedback for a lost
permission and access to cached work.

### Vinted companion

The 360 pixel side panel contains a listing selector, the selected product preview,
a Vinted tab selector, readiness messages and Fill saved listing. Empty, stale,
pending and incomplete listings explain the missing requirement beside the action.

Filling locks the action. An interrupted attempt requires explicit acknowledgement
before another fill. The successful state asks the seller to review the page and
submit manually. Open workspace returns to inventory.

## Responsive behavior

The wide view shows navigation, cards and details together. At 1024 pixels and below,
the detail panel becomes a modal sheet. At narrow widths the navigation becomes a
compact horizontal icon rail and filters wrap. The full editor and New product use
the full available viewport. The card grid allows a single column without overflow.

## Component mapping

| Element | Foundation |
| --- | --- |
| Buttons and icons | Existing base-nova-style Button adapted to Base UI Button, Lucide |
| Inputs and field labels | Base UI Input and Field with the shared tokens |
| Selects | Base UI Select, controlled values and real schema-like fixture options |
| Photo selection | Base UI Checkbox with labelled, disabled unsupported files |
| Card menus | Base UI Menu |
| Navigation tooltips | Base UI Tooltip |
| Details sheet and decisions | Base UI Dialog |
| Full editor and creation review | Base UI Dialog with a full-page layout |
| Product cards and navigation rail | Application compositions of standard controls |
| Status and loading | Shared status line, badges and skeletons |

The local control wrappers follow the repository's existing shadcn/base-nova
approach. The application-specific card and editor layouts are composed here.

## State and recovery

The visible prototype toolbar labels all data and operations as fictional and
provides scenario controls. These controls are for reviewing designs.

| State | What the seller sees |
| --- | --- |
| Loading | Product-shaped skeletons and a loading message |
| Empty inventory | A first-product instruction |
| No search results | Clear filters and a short explanation |
| Missing photo | Labelled image placeholder with metadata still usable |
| Lost folder permission | Restore access, cached work remains accessible |
| Connection error | Retry connection and a connection state in Settings |
| Unsaved form | Local-change feedback and a guarded selection decision |
| Saving | Progress beside the action and locked editing |
| Saved | Textual confirmation |
| Failed save | Entered values retained and Retry save |
| Pending confirmation | Check saved listing with editing held until confirmation |
| Stale edit | Reload saved version or Keep my edits |
| Interrupted fill | Check Vinted, then explicitly allow another fill |

The simulation snapshots the draft and product ID before saving. A later selection
cannot receive another item's result. Fictional work is persisted under
`sales-studio-design-v1` in local browser storage. Reset demo clears that entry.

## Integration gaps

1. `extension/studio-notion.js` currently returns inventory metadata without a
   photo field. Production cards need an explicit saved page-ID association to
   prepared local photos, plus the missing-photo state for uncovered products.
2. The existing listing-save operation requires photos and listing text.
   Production quick edits need a metadata operation that validates the page and
   schema, patches only edited fields, preserves unrelated content and reports
   uncertain outcomes. Its concurrency behavior needs integration verification.
3. `extension/studio-inbox.js` previously retained the destination select's value
   across products. The prototype derives each destination from the selected
   product. The production controller still needs its own fix and regression check.
4. The root `components.json` targets the Next app with React Server Components.
   The production extension needs client-side entry points and a static build,
   preserving the existing manifest key, extension identity and storage contracts.
5. Browser permission, token migration, Notion recovery and Vinted DOM behavior
   are represented as simulations here. They require the existing extension's
   service layer and isolated extension tests during production migration.

The prototype models a fictional save acknowledgement and a simplified stale
version. It does not reproduce remote API timing, multi-device conflicts or a
transactional Notion service. Persisted demo state uses localStorage. Production
continues to require the existing IndexedDB and durable-operation mechanisms.

## Imagery

`prototype/src/assets/demo-products.png` was generated with OpenAI ImageGen for
this design on 22 November 2026. It contains nine fictional studio product photos
in a 3 by 3 sheet. CSS displays the relevant cell in each square product window.
No personal source photos were used. Alternate photo IDs reuse the relevant demo
product image, so the prototype demonstrates ordering with filenames and positions.
Distinct alternate-angle photography is an integration asset requirement.

## Implementation order after design review

1. Confirm prototype feedback and hand over production file ownership.
2. Introduce the extension's static client build and compatible entry points.
3. Connect inventory reads and explicit photo associations.
4. Implement validated metadata edits and the destination regression fix.
5. Connect the full editor, photo preparation, save recovery and Vinted companion.
6. Run migration, browser, keyboard and responsive checks against the actual package.

## Documentation consulted

Component anatomy and interactions were checked against the official references.
[Base UI Dialog](https://base-ui.com/react/components/dialog),
[Base UI Select](https://base-ui.com/react/components/select),
[shadcn Base UI Button](https://ui.shadcn.com/docs/components/base/button).
