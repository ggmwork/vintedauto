# Reference: Sales_Studio

## Commands
Run them from the repo root. The package manager is pnpm 10.33.2.

| What | Command | Last result |
|---|---|---|
| Run the old app | `npm run dev` | Starts, real data loads, 2026-12-25 |
| Type check | `npm run typecheck` | Exit 0, 2026-12-25 |
| Lint | `npm run lint` | Exit 0, 2026-12-25 |
| Unit tests | `npm test` | 88 of 88 pass, exit 0, 2026-12-25 |
| Build the old app | `npm run build` | Exit 0, 2026-12-25 |
| Build the extension | `npm run build:extension` | Exit 0, same as the committed `dist`, 2026-12-25 |
| Browser test, extension UI | `npm run test:extension-ui` | Fails at the side panel step, 2026-12-25. The test clicks too early, see T1 in `docs/extension-known-issues.md`. It rewrites `docs/ui/production-evidence` |
| Browser test, standalone | `npm run test:standalone` | Exit 0, 2026-12-25 |

Set `VINTEDAUTO_DATA_DIR` to a temporary folder when you run tests.

## File map

| Path | Holds |
|---|---|
| `app/` | Pages and API routes |
| `lib/ai` | AI providers: OpenAI, Anthropic, Ollama, local CLI |
| `lib/storage`, `lib/data`, `lib/data-portability` | JSON storage, backup, export and import |
| `lib/watcher`, `lib/inbox`, `lib/intake`, `lib/grouping` | Photo folder watching and grouping |
| `lib/inventory`, `lib/drafts`, `lib/vinted` | Stock items, drafts, Vinted handoff |
| `extension/` | Sales Studio. Start with `extension/README.md` |
| `docs/00-index.md` | Index of all documents and which ones are current |
| `docs/archive/` | Old plans and research. History only |
| `docs/bug-review-and-fixes-2026-12-15.md` | Latest bug review |

## Notion links
- Stock: `Vendas Online`, `Sistema / Backend`, `Stock`. The direct link is not recorded here yet.

## Known risks
- The repo moved on 2026-12-25 from `Documents\ChatGPT\Sales_Studio` to
  `3D Objects\Projects\Sales_Studio`. A link at the old place points here. Do not delete it: the
  old Codex chats and maybe the loaded extension still use the old path. `node_modules` was
  reinstalled on 2026-12-25 and no longer needs it.
- Opening Workbench in the old app starts a watcher on the user's real photo folder and imports new
  photos. With empty test data it watches `watched-inbox` instead. Point tests at a temporary folder.
- Backup import writes to `.data-backups` and `.local/database-config.json` in the repo, even when
  `VINTEDAUTO_DATA_DIR` is set. Do not run import tests in this folder.
- Three older documents still name the old path: `ZCODE_DESIGN.md`, `ZCODE_SETUP.md` and the bug
  review.
