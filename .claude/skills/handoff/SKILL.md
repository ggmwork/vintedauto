---
name: handoff
description: Write the handoff for Sales_Studio before a session is renewed. Use for "/handoff" (project state, Command Center only) or "/handoff role" (one role's state).
---
# Handoff

Check the facts first: `git status --short`, `git log --oneline -5`, and the files you changed.
Only facts you checked now go under "Verified". Write no secrets.

## `/handoff`: the project handoff
Command Center only. Update `HANDOFF.md` in place. Keep its headings: Current state, Verified,
Not verified, Waiting on the user, Decisions to preserve, Open, Next action, First messages.
About 100 lines at most.

## `/handoff role`: a role handoff
Any role. Write `coordination/handoffs/<role>.md`, about 60 lines at most:
- Role and date
- Task in hand
- Verified
- Not verified
- Decisions
- Wrong turns, so the next session does not repeat them
- Next action

End by telling the user which file you wrote and what is not verified. Do not commit.
