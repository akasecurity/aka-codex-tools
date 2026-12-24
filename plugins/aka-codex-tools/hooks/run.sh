#!/bin/sh
# Starts the guard with node or bun. Codex lets a tool call run when a hook fails with any status but 2,
# so every way this can go wrong ends in exit 2.
dir=$(CDPATH= cd -- "${0%/*}" && pwd) || exit 2
cd / || exit 2 # bun reads settings from the folder it starts in, and that is the folder of the session
for js in node bun; do
  if command -v "$js" >/dev/null 2>&1; then
    "$js" "$dir/guard.mjs"
    rc=$?
    [ "$rc" -eq 0 ] && exit 0
    [ "$rc" -eq 2 ] || echo "aka-codex-tools: the guard failed (status $rc), so this call is blocked." >&2
    exit 2
  fi
done
echo "aka-codex-tools: node or bun is needed to run the guard, so this call is blocked." >&2
exit 2
