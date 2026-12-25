# Handoff: Sales_Studio

Written by the Command Center only, from whichever AI app the user is in. About 100 lines at most.
Only checked facts go under "Verified". No dated copies: Git keeps the history.

**Updated:** 2026-12-25, by the Command Center in Claude Code.

## Current state
The extension becomes the only Sales Studio. The old desktop app is moved into it, then retired.
Branch `main`, pushed up to `9faa9f1`. Step 1 of the plan (one name, docs sorted) is committed on
top of it and not pushed.

Plan, approved 2026-12-25:
1. One visible name and sorted docs. Done.
2. AI writing in the Sales Studio editor.
3. Vinted fields, including brand. The brand field was not found on Vinted on 2026-09-19.
4. Move the 6 finished items of the old app, after a check for duplicates in Notion.
5. Suggest photo links from `02_Stock`. The user confirms each one.
6. Retire the old app after real use. Full backup first, ask before any delete.

Each step from 2 to 5 gets its own short plan first.

## Verified
- The move kept all 102,594 files, with the same total size.
- `npm test`: 88 of 88 pass. `npm run typecheck` and `npm run lint`: exit 0.
- `.data` and `watched-inbox` did not change while the checks ran.
- Packages reinstalled. The old app builds and starts, and Inventory shows the 12 real items.
- The user runs the extension in Edge. It shows 92 products from Notion.

## Not verified
- `npm run test:extension-ui` fails at the side panel step. Test or product bug: not known.
- Live Notion saves, Vinted fill and AI calls.
- Codex and Antigravity have not been started in this folder yet.

## Waiting on the user
- A yes to push step 1.
- How AI writing works without a helper: an API key in the extension, or no AI.

## Decisions to preserve
- Claude Code, Codex and Antigravity share this folder. One app edits at a time.
- The user always publishes on Vinted by hand.
- Only the extension must exist: no desktop app, no helper program on the PC (user, 2026-12-25).
  So AI must be called from the extension itself. The Codex subscription cannot be used that way.
- AI may suggest a price. The user always confirms it.
- Hidden names stay: extension ID, manifest key, IndexedDB name, `VINTEDAUTO_*`, backup format.
- The folder and repo rename waits until the end.
- `..\freellmapi` is another person's open-source repo. It is not part of this project.

## Open
- `RTK.md` said to put `rtk` before every command. `rtk` is not on this PC's command path, so
  `AGENTS.md` now says to use it only when it is installed.

## Next action
Get the side panel failure explained, then write the short plan for step 2.

## First messages for fresh sessions

Command Center:

```text
You are the Command Center for Sales_Studio. Read AGENTS.md, HANDOFF.md and your block in
SKILLS.md. Check Git: branch, HEAD, uncommitted entries.
Reply with the files you read, anything that does not match the handoff, and the next action.
Change nothing. Then wait for me.
```

Coding:

```text
You are Coding for Sales_Studio. Read AGENTS.md, .claude/agents/coder.md, your block in SKILLS.md,
and coordination/handoffs/coding.md if it exists. Reply with the files you read. Change nothing.
Then wait for a brief.
```

Reviewer:

```text
You are the Reviewer for Sales_Studio. Read AGENTS.md, .claude/agents/reviewer.md and your block
in SKILLS.md. Reply with the files you read. Change nothing. Then wait for a brief.
```
