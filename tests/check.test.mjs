// scripts/check.mjs against a stub `codex app-server` that answers hooks/list the way Codex 0.177.1 and 0.180.0 do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "../plugins/aka-codex-tools");
const hook = (eventName, trustStatus, more = {}) => ({ eventName, trustStatus, enabled: true, pluginId: "aka-codex-tools@aka-codex-tools", ...more });

function check(hooks, { dir = plugin, stub } = {}) {
  const bin = mkdtempSync(join(tmpdir(), "act-bin-"));
  const answer = JSON.stringify({ data: [{ cwd: "/", hooks, warnings: [], errors: [] }] });
  if (hooks) writeFileSync(join(bin, "codex"), stub ?? `#!${process.execPath}
let b = "";
process.stdin.on("data", (d) => { b += d; let i; while ((i = b.indexOf("\\n")) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1);
  if (m.method === "initialize") console.log(JSON.stringify({ id: m.id, result: {} }));
  if (m.method === "hooks/list") console.log(JSON.stringify({ id: m.id, result: ${answer} })); } });
`);
  if (hooks) chmodSync(join(bin, "codex"), 0o755);
  const r = spawnSync(process.execPath, [join(dir, "scripts/check.mjs")], { encoding: "utf8", env: { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, HOME: bin, AKA_CHECK_TIMEOUT_MS: "1500" } });
  return { rc: r.status, text: r.stdout + r.stderr };
}
const both = (s) => [hook("preToolUse", s), hook("postToolUse", s)];

test("all hooks trusted: rc 0", () => assert.deepEqual([check(both("trusted")).rc, check(both("managed")).rc], [0, 0]));

for (const state of ["untrusted", "modified"]) test(`${state} hooks: rc 1, and it says to type /hooks`, () => {
  const r = check(both(state));
  assert.equal(r.rc, 1);
  assert.match(r.text, /\/hooks/);
});

test("one untrusted hook is enough, and it is named", () => {
  const r = check([hook("preToolUse", "untrusted"), hook("postToolUse", "trusted")]);
  assert.equal(r.rc, 1);
  assert.match(r.text, /PreToolUse/);
  assert.doesNotMatch(r.text, /PostToolUse/);
});

test("a hook that is off, or missing from the list: rc 1", () => {
  assert.equal(check([hook("preToolUse", "trusted", { enabled: false }), hook("postToolUse", "trusted")]).rc, 1);
  assert.equal(check([hook("postToolUse", "trusted")]).rc, 1);
});

test("no hooks listed at all: rc 1, and it does not send the user to trust them", () => {
  const r = check([]);
  assert.equal(r.rc, 1);
  assert.match(r.text, /hooks = false/);
  assert.doesNotMatch(r.text, /trust them/);
});

test("trusted hooks of another plugin do not count", () => {
  assert.equal(check(both("trusted").map((h) => ({ ...h, pluginId: "other@x" }))).rc, 1);
});

test("trusted, but the guard lets a bad command pass: rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "act-plugin-"));
  cpSync(plugin, dir, { recursive: true });
  writeFileSync(join(dir, "hooks/guard.mjs"), "");
  assert.equal(check(both("trusted"), { dir }).rc, 1);
});

test("it tries the copy Codex uses, not the one the check was started from: rc 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "act-plugin-"));
  cpSync(plugin, dir, { recursive: true });
  writeFileSync(join(dir, "hooks/guard.mjs"), "");
  assert.equal(check(both("trusted").map((h) => ({ ...h, sourcePath: join(dir, "hooks/hooks.json") }))).rc, 1);
});

test("no answer from Codex is 'could not check', never 'fine': rc 2", () => {
  assert.equal(check(null).rc, 2);
  assert.equal(check([], { stub: "#!/bin/sh\nexit 3\n" }).rc, 2);
  assert.equal(check([], { stub: "#!/bin/sh\nexec sleep 5\n" }).rc, 2);
});
