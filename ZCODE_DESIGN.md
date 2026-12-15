# Sales Studio design task

## Start here

Work in the current Zcode workspace.

```text
C:\Users\gonca\Documents\ChatGPT\Sales_Studio\vintedauto
```

Complete the project orientation in `ZCODE_SETUP.md` first. Reuse its findings
when already completed. Use the free GLM model verified during setup.

This task advances from read-only orientation to creating design artifacts and an
isolated prototype with fictional products. The output folder is
`docs/ui/zcode-design/`. You may create and edit files inside that folder.
Read the existing project files to understand behavior. Production extension
files, root dependencies, configuration and existing UI components are outside
this task's write scope.

Read `PRODUCT.md`, the applicable `AGENTS.md` instructions and
`docs/ui/zcode-extension-ui-brief.md`. Inspect both reference images yourself.

- `docs/ui/references/furniture-store-inventory.png`
- `docs/ui/references/noviq-clothing-inventory.png`

The user has approved the layout and component direction below. Proceed with one
coherent design. Record routine decisions in the design specification and keep
working. Ask only when a missing decision prevents meaningful progress.

## Outcome

Design a fast, practical inventory and listing workspace for a desktop Vinted
seller. Notion supplies the inventory database. The extension provides the
product browsing, editing, photo preparation and Vinted handoff experience.

Deliver a reviewable design covering the daily flow, plus an interactive prototype
using fictional data. The prototype should let the user browse cards, select a
product, make quick edits, open full details, reorder photos and start New product.
Represent saves and recovery as clearly labelled simulations.

## Approved component system

Use shadcn/ui with Base UI, React, TypeScript, Tailwind and Lucide.
Inspect the existing `components/ui` primitives before composing the prototype.
Use official component documentation and registry examples to verify unfamiliar
APIs. Keep generated components and any prototype-only build configuration inside
the output folder. Avoid running the root shadcn generator configuration, which
targets the older Next app.

Use standard library controls for buttons, fields, selects, badges, tooltips,
navigation and sheets/dialogs. Build the product cards and editors by composing
these controls. Use one set of tokens for typography, spacing, colors, borders,
focus and status treatment across all screens.

Package the prototype as static local files using the available build tooling.
Keep any necessary prototype dependencies scoped to its output folder. A separate
development server is outside this task. Report a missing rendering capability
accurately and finish the specification and available visual evidence.

## Visual direction

Use the furniture reference for the left navigation rail and right detail panel.
Use both references for photo-led cards, clear product names and compact metadata.
The clothing reference guides the denser inventory layout.

Use black, white and neutral-gray surfaces, borders and controls.
The user approved the layout and explicitly removed the brown accent. Use a readable
sans-serif and compact, comfortable form spacing. Product photos should retain
their aspect ratio and remain fully inspectable. Use the same thumbnail treatment
across cards. Provide a deliberate missing-photo state.

The seller is sorting and preparing products at a desktop in ordinary daylight.
Keep text, photo detail, selection and save status easy to distinguish.

Show the application canvas directly. Include only navigation, filters, labels,
metadata and actions that support the seller's tasks. Use real workflow states
from the project instead of borrowing promotional badges or sales metrics from
the references. Motion should communicate interaction and state changes.

## Screens and interactions

### Inventory workspace

The main canvas is a full-width extension-owned browser tab.

- Left icon navigation for Inventory, Photos and Settings. Provide accessible
  labels, hover/focus tooltips and a visible active state.
- A concise page title with a visible New product action.
- Search, status and category filters, active-filter feedback and Clear filters.
- A responsive product card grid. Each card shows its photo, name, actual status,
  category and price when available. Show quantity in details.
- Selecting a card opens that exact product in the right panel and makes the
  selection clear. Keep browsing context when changing or closing the selection.
- Distinguish loading inventory, no products and no matching search results.

### Quick-edit detail panel

- Show the selected product's main photo, name and current state.
- Provide quick edits for product name, category, quantity and listed price where
  the mapped schema supports them. Label unsupported fields appropriately.
- Include Save changes, Open full details and Close details.
- Make unsaved changes, saving, saved and failed saves visible near the action.
- Preserve edits or offer Save / Discard / Keep editing when changing products.
- Simulate a failed save that retains the entered values and allows a safe retry.
- Model product identity explicitly. Switching products resets the destination
  and selection state to the newly selected product's own values.

### Full product editor

- Open within the workspace and provide an obvious return to Inventory.
- Group supported product fields, listing title/description and photos clearly.
- Show the photo order and main photo. Provide Move earlier / Move later controls
  usable by keyboard. Dragging may supplement these controls.
- Show save destination, validation and local-versus-Notion save status.
- Represent saving to a new product and explicitly linking an existing product.
- Include a recoverable pending-confirmation state and a stale-edit conflict state.
- Returning to Inventory restores search, filters, selection and scroll position.

### New product and Photos

- New product starts with choosing photos for one item.
- Show source connection, source browsing, explicit selection and selected count.
- Let the user review the selected photos before entering product/listing details.
- Keep creation of the Notion item tied to the explicit save action.
- Show unsupported-file feedback, lost folder permission and available cached work.
- Keep archive browsing and source repair accessible without dominating daily work.
- Associate photos through explicit IDs. Folder or product names cannot establish
  a match between inventory and local photographs.

### Settings

- Group Notion connection and photo-folder connection separately.
- Show connection state and a useful repair action.
- Represent the existing saved-token and forget-token behavior.
- Keep credentials masked and use fictional values throughout the prototype.

### Chrome side panel

- Design the compact companion at 360 pixels wide.
- Show the saved listing, destination Vinted tab and fill readiness.
- Keep Fill saved listing unavailable until the required selections are valid.
- Explain a stale listing, interrupted fill or missing tab next to its action.
- Show fill feedback and the final manual review/publication step.
- Include Open workspace so the seller can return to the full inventory.

## Responsive behavior and accessibility

Show the wide layout at 1440 pixels and check the layout at 1280, 768 and 390
pixels. Collapse navigation and move details into a sheet or dedicated view as
space requires. The narrow design retains access to filters and editing actions.

Use labelled controls, visible keyboard focus, readable contrast, textual status
messages and clear disabled states. Restore focus when closing details or leaving
the full editor. Keep selecting a card and opening its action menu as distinct,
accessible interactions.

Design loading, empty, no-results, missing-image, permission-lost, connection-error,
unsaved, saving, saved, failed-save, pending-confirmation and stale-edit states.
Use fictional examples to demonstrate these states in the prototype or storyboard.

## Data and behavior boundaries

Follow the setup file's data-handling instructions. Use fictional product records,
IDs and prices. Use approved public or generated demo imagery when available and
record its source. A labelled placeholder is acceptable when imagery is unavailable.
Reference screenshots are layout inputs.

Read current interfaces before describing integration. The inventory response
previously omitted photo fields, and listing save required photos. Identify the
specific integration gaps for photo cards and metadata-only editing in the handoff.
Show honest empty or unavailable states for missing data.

The prototype simulates Notion and Vinted operations locally. Live service calls,
source-photo changes, credentials, commits, pushes and publication are outside
the design task. Existing production files remain owned by the coding task until
an explicit implementation handoff.

## Deliverables

Create the following inside `docs/ui/zcode-design/`.

1. `DESIGN.md` with the chosen visual tokens, screen structure, component mapping,
   interaction rules, state treatments, integration gaps and implementation order.
2. An interactive prototype with fictional products. Include a short README with
   the exact build/open steps and explain which operations are simulated.
3. Visual evidence of the inventory with a selected product at desktop width,
   full editor, New product flow, compact Chrome side panel and a narrow workspace.
   Capture through available permitted rendering tools. Report any unrendered
   surface explicitly.
4. A concise check record covering filtering, correct product selection, quick
   edits, navigation with unsaved changes, photo ordering and keyboard access.
   Use one small assert-based check for non-trivial prototype data transformations
   when existing checks do not cover them.

The prototype should have enough fictional products to evaluate card density and
filters, including a product without photos and one without an optional value.
Keep product status values aligned with the existing fixture/schema examples.

## Completion report

Return links to the deliverables, preview images, checks actually performed,
assumptions and unresolved integration work. Explain how the layout applies the
two references. Describe any library-specific compromises.

Finish at the design review milestone. Production UI migration follows a separate
implementation task after the proposed design and file ownership are reviewed.
