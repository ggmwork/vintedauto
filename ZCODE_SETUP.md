# Zcode project setup

## Open this workspace

Select this folder in the Zcode desktop app before starting the task.

```text
C:\Users\gonca\Documents\ChatGPT\Sales_Studio\vintedauto
```

The parent Sales_Studio folder also contains an unrelated project. Scope this task
to vintedauto. This Markdown file supplies project instructions. Selecting the
folder in Zcode establishes the workspace.

Select an available free GLM model and check its current allowance in Zcode before
sending a model request. The existence of a model name in a menu does not verify
free access. If free access cannot be verified, resolve that with the user before
running the task. Keep the user's provider settings and billing choices intact.

Start the chat with this instruction.

> Read ZCODE_SETUP.md in the selected workspace and perform its read-only project
> orientation. Return the requested report before editing implementation files.

## Your first task

Inspect the current project, understand its extension workflow and prepare to
implement the approved UI direction. This first task is read-only. Use the current
files as evidence and report discrepancies with the older handoff brief.

Confirm the resolved workspace path first. Restrict file reads to the source,
configuration, documentation and fictional tests listed below, plus their direct
source imports when needed. Read files in small batches. Summarize the important
behavior with file references instead of copying large source blocks into chat.

### Read in this order

1. `AGENTS.md` and its referenced `RTK.md`, `CAVEMAN.md` and `KARPATHY.md`.
2. `PRODUCT.md`.
3. `docs/ui/zcode-extension-ui-brief.md`.
4. The two public design references.
   - `docs/ui/references/furniture-store-inventory.png`
   - `docs/ui/references/noviq-clothing-inventory.png`
5. `package.json`, `components.json` and `extension/manifest.json`.
6. Current extension presentation and controllers.
   - `extension/inventory.html` and `extension/inventory.js`
   - `extension/sidepanel.html` and `extension/sidepanel.js`
   - `extension/studio-inbox.js` and the relevant rules in `extension/popup.css`
7. Shared extension logic, following only the relevant call paths.
   - `extension/studio-store.js`
   - `extension/studio-notion.js`
   - `extension/studio-photos.js`
   - Relevant message handlers in `extension/service-worker.js`
   - `extension/vinted-content-script.js` and `extension/vinted-form-adapter.js`
8. Existing standard components in `components/ui` and their direct source imports.
9. Read `tests/standalone-browser.cjs` and `tests/standalone-fixture.cjs` to understand
   verification. Inspect relevant test configuration and assertions as needed.

If RTK is available, follow the repository's command convention. If it is absent,
report that fact and use native read-only commands for this orientation.

## Agreed direction

Sales Studio is a fast, practical seller interface over a Notion database. The
extension provides the daily inventory and listing experience.

- Use shadcn/ui with Base UI, React, TypeScript, Tailwind and Lucide.
- Propose a small static Vite build for extension-owned UI pages.
- The inventory workspace opens in a full-width extension tab.
- Use left icon navigation, product photo cards and a right quick-edit panel.
- Provide a full editor for supported product fields, listing text and photo order.
- Include search, schema-backed filters and a visible New product action.
- Keep a compact Chrome side panel for filling the saved listing into Vinted.
- Use the approved black, white and neutral-gray interface. Product photos retain color.

The furniture reference guides navigation and panel placement. Both references
guide product cards. Use actual product fields and available photo associations.
The earlier brief's alternative-library discussion records the research. The
working choice for the plan is shadcn/ui with Base UI.

## Important facts to verify

The current extension uses plain HTML, JavaScript and CSS. The older Next app
contains React dependencies and some shadcn components. Installing packages in the
repository does not make them available automatically to the extension.

The root `components.json` targets the Next app and uses `rsc: true`. Plan separate
client-side extension configuration before using a component generator.

The inventory response previously returned metadata without a photo field.
Identify existing explicit Notion page-ID associations to local photos and describe
coverage gaps. Names and folder names cannot establish product identity.

Quick product edits need to work without listing photos. Check the existing save
operation's requirements before proposing to reuse it for metadata editing.

Recheck the previously reproduced destination bug in `studio-inbox.js`. Selecting
an existing Notion destination for item A and switching to item B could retain A's
unsaved destination. Trace the current code and report whether it still applies.

Check the current persistent-token implementation through source and test
assertions. Another coding chat has owned that change. File ownership for the
redesign will be handed over explicitly before implementation.

## Scope and data handling

This setup authorizes reading the current project's allowlisted source. It replaces
the older brief's sanitized-checkout requirement for this orientation. Later
implementation stages must follow the lead's supplied workspace and file scope.

Keep .env files, credentials, user account data, browser profiles, private photos,
real inventory exports, logs and databases outside the inspection. Report source
identifiers and configured values in redacted form. Use fictional examples in the
report. Reference images under docs/ui/references are approved design inputs.

For this task, read source and tests without executing the application or browser
fixtures. Dependency installation, generated files, provider changes, live service
requests, commits, pushes and publication belong to later explicit tasks.

Preserve the existing extension identity and storage contracts in your plan.
Account for old drafts, saved folder permissions, cached photos, pending Notion
saves, stale-edit guards and interrupted-fill recovery. Keep final Vinted
publication manual and source photographs read-only.

## Return this report

Keep the report concise and provide source paths for findings.

1. Confirm the resolved workspace and the files inspected. Report the exact selected
   model if Zcode exposes it, and distinguish verified allowance from unknown access.
2. Map the normal workflow from source photos to Notion save and Vinted fill.
3. Describe the UI entry points, shared services, reusable components and test coverage.
4. List concrete broken flows or data gaps, ranked by user impact. Separate findings
   traced in source from behavior reproduced by existing test evidence.
5. Propose exact file ownership and build/package changes for the first UI stage.
6. Describe one screen with fictional products to review before connecting live data.
7. List necessary verification for persistence, save recovery, photo order, keyboard
   access and narrow Chrome side-panel layouts.
8. State unresolved decisions and blockers. Finish after the report and await the
   first implementation task with its file scope.
