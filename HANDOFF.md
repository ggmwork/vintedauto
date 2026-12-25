# Handoff: Sales_Studio

Written by the Command Center only, from whichever AI app the user is in. About 100 lines at most.
Only checked facts go under "Verified". No dated copies: Git keeps the history.

**Updated:** 2026-12-25, by the Command Center in Claude Code.

## Current state
The repo moved to `3D Objects\Projects\Sales_Studio\vintedauto` and now has the team files. No
product code changed. Branch `main`. The team files are committed on top of `efe2a68`. Nothing is
pushed yet: 3 older commits plus the team files commit.

## Verified
- The move kept all 102,594 files, with the same total size.
- `npm test`: 88 of 88 pass. `npm run typecheck` and `npm run lint`: exit 0.
- `.data` and `watched-inbox` did not change while the checks ran.

## Not verified
- The app and the extension have not been opened since the move.
- `npm run build`, `npm run build:extension` and the browser tests have not been run.
- Codex and Antigravity have not been started in this folder yet.

## Waiting on the user
- A yes to push the 4 commits.
- What to work on next.

## Decisions to preserve
- Claude Code, Codex and Antigravity share this folder. One app edits at a time.
- The user always publishes on Vinted by hand.
- `..\freellmapi` is another person's open-source repo. It is not part of this project.

## Open
- `RTK.md` said to put `rtk` before every command. `rtk` is not on this PC's command path, so
  `AGENTS.md` now says to use it only when it is installed.

## Next action
Ask the user what to work on first.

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
