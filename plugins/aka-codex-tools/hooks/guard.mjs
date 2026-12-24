// PreToolUse and PostToolUse guard for Codex: a thin adapter around guard-core (lib/guard-core.js).
// It decides nothing itself. Any error is a block, because Codex runs the call when a hook fails.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";

const NAME = "aka-codex-tools";

function fail(why) {
  process.stderr.write(`${NAME}: ${why}, so this call is blocked.\n`);
  process.exit(2);
}

// Every answer as well-formed text.
const wellFormed = (_, v) => (typeof v === "string" ? v.replace(/\p{Surrogate}/gu, "\ufffd") : v);
const say = (out) => process.stdout.write(JSON.stringify(out, wellFormed) + "\n");

function before(core, policy, { tool_name: tool, tool_input: input, cwd }) {
  let decision;
  if (tool === "Bash") {
    if (typeof input?.command !== "string") return fail("the shell call has no command to check");
    // Commands of the user's own that only take a text, such as "mytool send, notes add".
    const textCommands = (process.env.CT_TEXT_COMMANDS ?? "").split(",");
    decision = core.evaluateBash(input.command, { scanSecrets: policy.scanSecrets(tool), textCommands });
  } else if (tool.startsWith("mcp__")) {
    decision = core.evaluateMcpInput(tool, input, { scanSecrets: policy.scanSecrets(tool) });
  } else return;

  if (decision.kind === "block") {
    return say({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: `${NAME} blocked this call: ${decision.reason}` } });
  }
  if (decision.kind !== "allow") return fail(`guard-core gave an unknown answer (${decision.kind})`);
  // No trufflehog is a normal install, not news on every command.
  const notices = (decision.notices ?? []).filter((n) => n.reason !== "not-installed").map((n) => n.message);
  // Work that git has not saved is copied before the command throws it away. The agent is told, the command runs.
  let kept = [];
  try { if (tool === "Bash") kept = core.keepUnsavedWork(input.command, cwd).map((n) => n.message); } catch {} // no copy is no reason to block
  if (notices.length || kept.length) say({
    ...(notices.length ? { systemMessage: `${NAME}: ${notices.join("; ")}` } : {}),
    ...(kept.length ? { hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: `${NAME}: ${kept.join("\n")}` } } : {}),
  });
}

// Codex cannot edit a tool result, but a block replaces it with the reason. So the reason is the cleaned result.
function after(core, policy, { tool_name: tool, tool_response: response }) {
  if (!policy.redactOutput(tool)) return;
  const { value, count, labels, truncatedScan } = core.redactValue(response, undefined, { maxChars: Infinity });
  if (truncatedScan) return say({ systemMessage: `${NAME}: the output of ${tool} was nested too deeply to check for secrets in full` });
  if (!count) return;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  say({ decision: "block", reason: `${NAME} removed ${count} secret(s) from this output (${[...new Set(labels)].join(", ")}). The call itself ran. The output without them:\n${text}` });
}

try {
  const event = JSON.parse(readFileSync(0, "utf8"));
  if (typeof event?.tool_name !== "string") throw new Error("the hook input names no tool");
  const core = await import("./lib/guard-core.js");
  const root = process.env.CODEX_HOME;
  const policy = core.coexistencePolicy(core.detectAitc("codex", { home: homedir(), roots: root && isAbsolute(root) ? [root] : undefined }));
  if (event.hook_event_name === "PreToolUse") before(core, policy, event);
  else if (event.hook_event_name === "PostToolUse") after(core, policy, event);
} catch (e) {
  fail(`the guard could not check it (${e instanceof SyntaxError ? "unreadable input" : e.message})`);
}
