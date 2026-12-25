# Reference: Sales_Studio

## Commands
Run them from the repo root. The package manager is pnpm 10.33.2.

| What | Command | Last result |
|---|---|---|
| Run the app | `npm run dev` | Not run since the move |
| Type check | `npm run typecheck` | Exit 0, 2026-12-25 |
| Lint | `npm run lint` | Exit 0, 2026-12-25 |
| Unit tests | `npm test` | 88 of 88 pass, exit 0, 2026-12-25 |
| Build the app | `npm run build` | Not run since the move |
| Build the extension | `npm run build:extension` | Not run since the move |
| Browser test, extension UI | `npm run test:extension-ui` | Not run since the move. Failed once in the past: flaky |
| Browser test, standalone | `npm run test:standalone` | Not run since the move |

Set `VINTEDAUTO_DATA_DIR` to a temporary folder when you run tests.

## File map

| Path | Holds |
|---|---|
| `app/` | Pages and API routes |
| `lib/ai` | AI providers: OpenAI, Anthropic, Ollama, local CLI |
| `lib/storage`, `lib/data`, `lib/data-portability` | JSON storage, backup, export and import |
| `lib/watcher`, `lib/inbox`, `lib/intake`, `lib/grouping` | Photo folder watching and grouping |
| `lib/inventory`, `lib/drafts`, `lib/vinted` | Stock items, drafts, Vinted handoff |
| `extension/` | Chrome extension. Start with `extension/README.md` |
| `docs/00-index.md` | Index of all documents and which ones are current |
| `docs/33-current-state-and-next-step.md` | Product state in May 2026. Older than the code |
| `docs/bug-review-and-fixes-2026-12-15.md` | Latest bug review |

## Notion links
- Stock: `Vendas Online`, `Sistema / Backend`, `Stock`. The direct link is not recorded here yet.

## Known risks
- The repo moved on 2026-12-25 from `Documents\ChatGPT\Sales_Studio` to
  `3D Objects\Projects\Sales_Studio`. A link at the old place points here. Do not delete it: the
  `node_modules` links, the old Codex chats and maybe the Chrome extension still use the old path.
  A fresh `pnpm install` in the root and in `extension/ui` removes the need for `node_modules`.
- Three older documents still name the old path: `ZCODE_DESIGN.md`, `ZCODE_SETUP.md` and the bug
  review.
