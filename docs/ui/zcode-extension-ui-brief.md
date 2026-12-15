# Sales Studio extension UI handoff

Prepared 22 November 2026. Proposed setup and implementation brief for review.

## Product and visual brief

Sales Studio is the seller-facing interface over a Notion inventory database.
The Chrome extension owns the daily experience. Success means finding a product,
editing it and preparing its Vinted listing quickly, with visible save status and
recoverable failures.

The user selected these patterns explicitly.

- Left icon navigation from `references/furniture-store-inventory.png`.
- Product photo cards from both that reference and `references/noviq-clothing-inventory.png`.
- A right detail panel for quick edits.
- A full detail mode for all supported product fields and photo ordering.
- Search, filters and a visible New product action.
- Established UI components in place of independently styled controls.

Proposed navigation is Inventory, Photos and Settings. The full editor opens
within the workspace and returns to the same search, filters, selection and scroll
position. The Chrome side panel provides the compact companion for filling Vinted.
The main workspace is an extension-owned browser tab, so the desktop layout has
room for cards and a detail panel. Both surfaces ship inside the extension.

Use a light neutral surface provisionally, matching both references. Accent color
and final typography remain open for review. Use the furniture reference for
navigation and panel placement and the clothing reference for card density.
Photo cards communicate real product identity. Render name, actual status,
category and price when supplied by the data. Quantity belongs in the detail panel
unless it is needed to distinguish products. Show a clear missing-photo state.
Keep icons labelled for assistive technology and expose tooltips on focus and hover.

Start with search, status and category filters, an active-filter count and Clear
filters. Use existing schema options. Add further filters only when supplied
product data and a demonstrated task support them.

The right panel shows the selected photo, identity, current values, save feedback,
quick editable fields and Open full details. Propose product name, category,
quantity and listed price as quick fields, subject to schema validation. Broader
status editing must retain the existing workflow's allowed transitions.
Use an explicit Save changes action for Notion writes. Local listing text retains
the existing browser persistence. A user can distinguish local changes, saving,
saved to Notion, and a save awaiting confirmation. Switching products or closing
an editor must preserve local changes or offer a clear save/discard decision.

New product starts the existing explicit photo selection and product preparation
flow. Notion creation occurs on the user's save action. Full details covers mapped
product fields, Vinted title and description, selected photos, photo order,
validation, save destination and save recovery. Keep photo ordering usable with
keyboard-accessible Move earlier / Move later controls even if dragging is added.

## Recommended setup

Use React + TypeScript, shadcn/ui's Base UI components, Tailwind and Lucide.
Use a small Vite production build for the extension workspace and Chrome side
panel. React, Base UI, Tailwind and Lucide already exist in the older Next app.
The extension currently has plain HTML, CSS and JavaScript and needs its own build.
Audit existing `components/ui` before reusing components. Use extension-specific
client configuration and paths. The root `components.json` targets the Next app
with `rsc: true`, so running its generator indiscriminately can change the wrong UI.

Compose standardized Sidebar, Button, Card, Badge, Field/Input, Select/Combobox,
Popover, Tooltip, Sheet/Dialog, Skeleton and Alert components. Product cards,
photo selection and the editor remain application-specific compositions. shadcn
places component source in the project, which makes maintenance our responsibility.

Meta Astryx is a credible alternative if packaged imported components are the
priority. Its official repository currently labels it beta. It supports React 19+
and ships prebuilt CSS and JS, so consumers can use it without configuring a
StyleX compiler. Its CLI provides component documentation and templates for agents.
Choose one main component system for this redesign.

## Prompt for Zcode

You are implementing the Sales Studio Chrome extension UI. Read this whole brief,
the supplied AGENTS.md and PRODUCT.md, and the two design reference images before
proposing changes. Your first response must be a read-only implementation plan.

### Working agreement

The lead owns architecture, UX, data contracts, token handling and Notion behavior.
Implementation will be delegated to you in bounded stages. Another coding chat
has owned the persistent Notion-token change. Verify the handoff status and obtain
the exact stage's file ownership from the lead before editing shared files.
Use the verified free GLM model selected by the lead. Report its exact model ID.
Provider selection and billing changes belong to the lead.

For initial read-only orientation, follow `../../ZCODE_SETUP.md` in the current
project. For implementation, use the workspace and file scope supplied by the
lead, with approved source files, public reference images and fictional fixtures.
Keep credentials, personal
inventory, private photographs, .env files and browser profiles outside your
inputs. Run tests with disposable profiles and mocked Notion/Vinted responses.
Live Notion/Vinted writes, publication, commits and pushes require a separate
explicit instruction. Source photos are read-only. A local app server is outside
this task. Build static extension files for isolated tests.

### First response

1. Map the current workspace, side panel, UI controllers, data modules and browser
   tests. Identify existing component primitives and their imports.
2. Describe the proposed UI entry points, build output, manifest paths and how the
   package retains the existing extension identity and stored data.
3. Return a component-to-screen mapping and exact file list for each stage below.
4. Identify missing data or API support for card photos and quick edits. Explain
   the smallest shared change that supports each feature.
5. Return validation steps and unresolved choices. Present assumptions explicitly.

### Delivery stages after handoff

1. Build one synthetic-data screen showing icon navigation, searchable/filterable
   product cards and a selected-item detail panel. Show a narrow-width variant.
   Obtain the lead's visual review before applying the design across the extension.
2. Add the production extension UI build. Package executable code locally for MV3.
   Preserve the manifest key, extension identity, storage keys, IndexedDB identity,
   existing records and message contracts. Retain safe entry points while migrating
   controllers. Each surface must have one owner for events and state updates.
3. Connect inventory reads, product selection, filters and explicit photo links.
   Associate local photos through the existing saved Notion page ID. Establish an
   explicit link when one is missing. Folder or product names cannot establish
   identity. Current inventory() returns metadata without a photo field. Report
   the coverage limitation and the minimum proposal for products without a saved
   photo association. A missing-photo placeholder remains usable.
4. Implement the quick editor, full editor and New product flow against the shared
   services. Inventory metadata editing must work for products without listing
   photos. A listing-save function that requires photos cannot stand in for a
   metadata-edit operation. Any needed operation validates schema and page identity,
   patches only explicitly edited properties, preserves unrelated page content,
   and handles uncertain results and stale edits. Review this shared change with
   the lead before implementation. Both editors use the same persistence and
   validation rules. Changing selection must never carry a save destination from
   one product to another.
5. Adapt the Chrome side panel and finish accessibility and failure handling.
   Present the final screenshots, verification results and remaining limitations.

### Behavior to preserve

Reuse `studio-store.js`, `studio-notion.js`, `studio-photos.js`, the service worker
and Vinted adapter through their existing interfaces wherever correct. Read their
callers before changing a shared function. Move presentation concerns out of
`inventory.js`, `studio-inbox.js` and `sidepanel.js` as the React UI takes ownership.

Preserve the durable pending-save recovery and saved-revision guard for Vinted.
Preserve explicit existing-page linking and field-update consent. Local listing
changes invalidate the saved revision until reviewed and saved. A failed or
uncertain save must retain the user's work and offer the existing recovery path.
Vinted submission remains manual. Keep the completed persistent-token storage,
migration and forget action. Show connection repair where relevant.

Preserve the saved parent-folder permission and discovery of Inbox and Stock,
explicit grouping, ignored processed folder, archive review, bounded thumbnails,
sequential image preparation, cached working items and read-only source access.
Keep selections across harmless view changes. Keep existing saved photo ordering.

### Responsiveness, performance and accessibility

On wide screens, show navigation, cards and the detail panel together. On narrower
screens, collapse navigation and show details as an accessible sheet or dedicated
view with a return action. Full details retains the browsing context on return.
Adapt the Chrome side panel to its own available width. Test the package at
representative 1440, 1280, 768 and 390 pixel widths and the side panel at 360 pixels.

Keep search, filters and selection responsive using already loaded metadata.
Read thumbnail files only when needed and release object URLs. Reuse the existing
bounded photo loading. Avoid a Notion request on each keystroke. Show useful local
working items while remote data loads. Report measured loading and interaction
behavior with fixtures, including a large metadata inventory and photo index.

Use labelled controls, visible focus, accessible icon buttons, textual statuses,
focus restoration and keyboard-operable selection and reordering. Provide loading,
empty, no-results, missing-image, permission-lost, offline/error, saving, saved,
pending-confirmation and stale-edit states. Keep failed edits visible and recoverable.

### Acceptance and review evidence

- Opening the extension normally reaches the workspace and the Vinted companion.
- Search and filters compose correctly and clear predictably.
- Selecting a card opens the correct product and explicit photo association.
- Quick edits and full edits persist to the intended item and survive reopening.
- New product creates one item after an explicit save, including a retried save.
- Photo order persists and the saved order reaches the Vinted fixture.
- Existing drafts, grants, cached photos and pending operations survive migration.
- Switching two items cannot reuse the previous item's unsaved Notion destination.
- Save recovery avoids duplicate creation. Concurrent editors surface stale changes.
- Fill is available only with a saved revision and selected compatible tab.
- No Vinted publication occurs in the browser checks.
- Production output bundles code locally and works without a development server.
- Relevant lint, type checks and isolated browser checks pass. Investigate any
  failure against the current baseline. The earlier unrelated prompt-text test
  failure is context to verify, not a task to repair without checking its cause.

Return changed paths, a short explanation of the final behavior, before/after
screenshots using fictional products, checks run, and any limitations. Read every
generated change before declaring the stage complete.

## Sources checked

- shadcn components and ownership model https://ui.shadcn.com/docs
- shadcn agent tooling https://ui.shadcn.com/docs/mcp
- shadcn Base UI sidebar https://ui.shadcn.com/docs/components/base/sidebar
- shadcn Vite setup https://ui.shadcn.com/docs/installation/vite
- Base UI accessibility https://base-ui.com/react/overview/accessibility
- Astryx beta status and agent tooling https://github.com/meta/astryx
- Astryx prebuilt distribution https://github.com/meta/astryx/blob/main/packages/core/README.md
- Chrome MV3 packaging https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
