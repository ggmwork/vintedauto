# Sales Studio design preview

Open [the built prototype](prototype/dist/index.html) in a desktop browser.
It is a self-contained HTML file and uses fictional products with simulated saves.

The preview includes inventory cards, quick edits, a full editor, photo selection,
New product, connection settings and a compact Vinted companion. Use the top
prototype toolbar to switch to the side panel and choose failure scenarios.
Reset demo returns to the original fictional inventory.

Demo changes persist in the browser's local storage for this file. Browser file
storage behavior can differ across browsers and private browsing modes.

## Build and checks

Run these commands from `docs/ui/zcode-design/prototype`.

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm checks
pnpm build
node checks/browser-checks.cjs
```

The browser checks use installed Chrome in headless mode, a disposable profile and
the local built HTML. Web requests are blocked. Set `STUDIO_TEST_CHROME` to an
alternate Chrome executable path when needed. Screenshots and results are written
to `../evidence`. The profile is closed and cleaned after the run.

## Review files

- [Design specification](DESIGN.md)
- [Verification record](CHECKS.md)
- [Desktop inventory](evidence/inventory-desktop.png)
- [Full editor](evidence/full-editor.png)
- [New product](evidence/new-product.png)
- [Narrow workspace](evidence/workspace-narrow.png)
- [Narrow details](evidence/details-narrow.png)
- [Chrome side panel](evidence/chrome-sidepanel.png)

The prototype uses Base UI controls with shadcn/base-nova-style wrappers. Product
photos are generated demo imagery. Notion, folder permissions, token management
and Vinted filling are local simulations. Production extension integration is
the next implementation stage after design review.
