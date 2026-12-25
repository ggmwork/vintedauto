# Sales_Studio (product name: Sales Studio, repo `vintedauto`)

Every AI app reads this file: Claude Code, Codex and Antigravity. Keep all project rules here,
never in one app's own file.

Working style, kept from the earlier rules. If your app does not open these links, read the files:
@CAVEMAN.md
@KARPATHY.md

If the `rtk` command is installed, put it before shell commands (see `RTK.md`). If it is not, run
commands normally.

## 1. Purpose and language
Sales Studio is a browser extension (the user runs it in Edge) that reads stock from Notion, prepares
photos and listings, and fills the Vinted form. The user is a Vinted seller. An older desktop app in
`app/` and `lib/` is being moved into it and will then be retired. Do not add features to the old app.
The only product name shown to the user is "Sales Studio".
Docs and commits are in English. Product rules are in `PRODUCT.md`.

## 2. Contracts
What must never change without the user's yes:
- The user always does the final publish on Vinted by hand. No unattended publishing, no private
  Vinted API, no auto-reposting, no cloning between accounts.
- Notion Stock is the inventory source of truth for the extension.
- The extension's manifest key, its ID, and its IndexedDB name and version.
- The formats in `.data`. It holds real seller data. Tests must use a temporary
  `VINTEDAUTO_DATA_DIR`, never `.data`.

## 3. Architecture
- `extension/`: Sales Studio, an MV3 extension. Its React UI is in `extension/ui`.
- `app/`: old desktop app, Next.js pages and API routes. To be retired.
- `lib/`: old app logic: AI providers, storage, watcher, grouping, inventory, Vinted handoff.
- `types/`, `tests/`: shared types and tests.
- Local JSON and file storage in `.data`. Photos arrive in `watched-inbox`. Git ignores both.

More detail is in `docs/REFERENCE.md`. The document index is `docs/00-index.md`.

## 4. Roles

| Role | Session title | Area | Role file | Model | Effort | Job |
|---|---|---|---|---|---|---|
| Command Center | `Sales_Studio · Command Center` | Global | none | opus | medium | Talks to the user, plans, writes briefs, verifies, small fixes, commits with a yes. Standing |
| Coding | `Sales_Studio · Coding` | Coding | `.claude/agents/coder.md` | sonnet | medium | Code, tests, fixes at level 1 and 2. Standing |
| Reviewer | `Sales_Studio · Reviewer` | Maintenance | `.claude/agents/reviewer.md` | opus | medium | Read-only review after level 2 and 3 changes. Fresh for each review |

Level 3 code work goes to a Coding session on opus at high effort, with the same role file.
Models are for Claude Code. In Codex or Antigravity, use a model of similar strength.
Add a role only when the user approves it. Then update this table, `SKILLS.md`,
`.claude/team.json` and `.claude/agents/` together.

## 5. File ownership

| Role | Owns (may edit) | Does not edit |
|---|---|---|
| Command Center | `AGENTS.md`, `SKILLS.md`, `HANDOFF.md`, `docs/`, `.claude/`, small fixes in code | Files a specialist is working on |
| Coding | The code and tests named in its brief, its own role handoff | Rules, `HANDOFF.md`, `.claude/` |
| Reviewer | Nothing | Everything |

One owner per file at a time.

**Working from more than one AI app:** all apps share this folder, so only one may edit at a time.
- Before you start: read `HANDOFF.md` and run `git status`. If there are changes you did not make
  and the handoff does not explain them, ask the user before you edit.
- Before the user switches app: update `HANDOFF.md`. The next app cannot see your chat.

## 6. Workflow

| Intent | Route |
|---|---|
| Small isolated fix | **Fast:** inspect, fix, focused checks, two-line report (Command Center) |
| Feature, shared part, anything touching a live system | **Full:** brief, implement, verify, Reviewer, report |
| Planning, review, research, audit | **Planning only:** findings, no product changes |
| Resume | Read this file and `HANDOFF.md`, check Git state and files, continue |

Before anything bigger than a few steps: ask the user up to 5 questions, show a short plan, wait
for the OK. The brief shape is in `docs/BRIEF-TEMPLATE.md`.

## 7. Ask first and never
**Ask first:** commit, push, merge, install, delete, release, any write to Notion or Vinted, any
change to `.data`.

**Never:** read `.env` files, keys or tokens. Force-push. `git reset --hard` or `git clean`. Send
email. Use subagents for project work. Approve a permission prompt for the user.

## 8. Quality levels

| Level | Typical work | Checks |
|---|---|---|
| 1 Basic | Isolated change in one feature | Read the code and Git state, `npm run typecheck`, the focused test |
| 2 Extended | Shared UI, new control, shared rules | Level 1 plus `npm test`, `npm run lint`, affected states (empty, loading, error, disabled), one polish pass. For the extension: `npm run build:extension` and `npm run test:extension-ui` |
| 3 Critical | Notion writes, `.data` formats, backup and import, the Vinted form fill | Level 2 plus `npm run build`, contract review, failure and recovery paths, a Reviewer pass, a test in the real app when possible |

Every report says **Changed**, **Checks** (each command with its exit code), **Not verified** and
**Decisions needed**. Use the words Verified, Partially verified, Blocked or Failed.

## 9. Tokens and renewal
- Load only your own block in `SKILLS.md`. Read sections, not whole folders. `docs/` has more than
  50 files, so start from the index.
- A session is due for renewal after 3 compactions, or when its feature is merged and stable.
  Never in the middle of an edit. The user decides.
- Before renewal, follow `.claude/skills/handoff/SKILL.md`. In Claude Code that is `/handoff`
  (Command Center) or `/handoff role` (any other role).
