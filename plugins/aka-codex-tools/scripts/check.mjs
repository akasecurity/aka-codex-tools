#!/usr/bin/env node
// Are the guards of this plugin on? Codex skips hooks the user has not trusted, and `codex exec` does so without a
// message. This asks Codex for the state of each hook (`codex app-server`, hooks/list: no model, no login), then
// gives the guard a command it must block.
// Exit 0: on. 1: off, with what to do. 2: could not check.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "aka-codex-tools";
const TIMEOUT = Number(process.env.AKA_CHECK_TIMEOUT_MS) || 15000;

function done(rc, text) {
  (rc ? console.error : console.log)(text);
  process.exit(rc);
}

function listHooks() {
  return new Promise((resolve, reject) => {
    const codex = spawn("codex", ["app-server"], { stdio: ["pipe", "pipe", "ignore"] });
    const end = (fn, value) => { clearTimeout(timer); codex.kill(); fn(value); };
    const timer = setTimeout(() => end(reject, new Error("Codex did not answer in time")), TIMEOUT);
    const send = (message) => codex.stdin.write(JSON.stringify(message) + "\n");
    codex.on("error", () => end(reject, new Error("the codex command was not found")));
    codex.on("exit", () => end(reject, new Error("codex app-server stopped without an answer")));
    codex.stdin.on("error", () => {}); // it stopped; "exit" reports that
    let buffer = "";
    codex.stdout.setEncoding("utf8").on("data", (chunk) => {
      buffer += chunk;
      for (let i; (i = buffer.indexOf("\n")) >= 0; ) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        let message;
        try { message = JSON.parse(line); } catch { continue; }
        if (message.error && (message.id === 1 || message.id === 2)) return end(reject, new Error(`Codex refused the question: ${message.error.message}`));
        if (message.id === 1) {
          send({ method: "initialized" });
          send({ id: 2, method: "hooks/list", params: { cwds: [process.cwd()] } });
        }
        if (message.id === 2) return end(resolve, message.result.data.flatMap((entry) => entry.hooks));
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: NAME, version: "1" } } });
  });
}

let listed;
try {
  listed = (await listHooks()).filter((h) => h.pluginId?.startsWith(`${NAME}@`));
} catch (e) {
  done(2, `? Could not check whether the hooks of ${NAME} are on: ${e.message}.\n  Run this check in a terminal outside Codex, or type /hooks in Codex and look there.`);
}

// The copy Codex uses; its cache can hold another version, and this script may have been started from that one.
const active = listed.find((h) => h.sourcePath)?.sourcePath;
const root = active ? join(dirname(active), "..") : join(dirname(fileURLToPath(import.meta.url)), "..");
const events = Object.keys(JSON.parse(readFileSync(join(root, "hooks/hooks.json"), "utf8")).hooks);
const on = (h) => h.enabled && (h.trustStatus === "trusted" || h.trustStatus === "managed");
const off = events.filter((event) => {
  const mine = listed.filter((h) => h.eventName.toLowerCase() === event.toLowerCase());
  return !mine.length || !mine.every(on);
});
if (!listed.length) done(1, `! Codex lists no hooks of ${NAME}, so they check nothing.
  Either the plugin is not installed or enabled here (codex plugin list), or hooks are turned off in Codex's
  config.toml ([features] hooks = false).`);
if (off.length) done(1, `! The hooks of ${NAME} are off (${off.join(", ")}), so they check nothing.
  1. Type /hooks in Codex, review the hooks of ${NAME} and trust them.
  2. Start a new Codex session.
  Codex keeps hooks off until you trust them, and asks again after an update that changes one. \`codex exec\` skips
  untrusted hooks without a message.`);

const probe = JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: 'echo "echo hello" | bash' } });
const guard = spawnSync("/bin/sh", [join(root, "hooks/run.sh")], { input: probe, encoding: "utf8", timeout: TIMEOUT });
if (!guard.stdout?.includes('"permissionDecision":"deny"')) {
  done(1, `! The hooks of ${NAME} are trusted, but the guard did not work as it should.\n  ${guard.stderr?.trim() || "It let a command pass that it must block."}`);
}
done(0, `The hooks of ${NAME} are on: ${events.join(" and ")} are trusted, and the guard blocks a test command.`);
