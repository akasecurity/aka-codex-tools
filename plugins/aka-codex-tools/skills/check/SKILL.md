---
name: check
description: Use after aka-codex-tools was installed or updated, or when the user asks whether its guards or hooks are on, trusted or working.
---

# Check that the guards are on

Run `node "<this skill's folder>/../../scripts/check.mjs"` and show the user its text as it is.
It needs node. Don't use `bun` in its place: that runs settings from the folder of the session. Without node, send the
user to `/hooks`.
Run it outside the sandbox (ask for approval): inside, it cannot start `codex app-server` and ends with exit 2.

| Exit | Meaning |
|---|---|
| 0 | The hooks are trusted and the guard blocks a test command |
| 1 | The guards are off; the text says what to do |
| 2 | It could not find out. Say so. Never report this as "fine" |

Only the user can trust the hooks, in `/hooks`. Don't edit Codex's config to trust them, and don't suggest
`--dangerously-bypass-hook-trust`.
