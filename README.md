<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/cover-dark.svg">
  <img src="media/cover-light.svg" alt="aka-codex-tools by AKA Security, guards for the Codex CLI. Illustration: five lanes, one for each coding agent, run under one gate labeled guards. In the Codex lane a van labeled curl | bash is stopped at a lowered barrier, and a vehicle labeled codex drives on." width="100%">
</picture>

<p align="center">
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="#what-it-does"><b>What it does</b></a> &nbsp;·&nbsp;
  <a href="#what-this-does-not-stop"><b>What this does not stop</b></a> &nbsp;·&nbsp;
  <a href="SECURITY.md"><b>Security</b></a>
</p>

<h3 align="center">Guards for the Codex CLI.</h3>

<p align="center">
  <img alt="version" src="https://img.shields.io/github/v/tag/akasecurity/aka-codex-tools?label=version&color=blue">
  <img alt="license" src="https://img.shields.io/github/license/akasecurity/aka-codex-tools?color=green">
</p>

The AKA tool kits are siblings of each other, one for each coding agent. The others are for
[Claude Code](https://github.com/akasecurity/aka-claude-tools),
[Antigravity](https://github.com/akasecurity/aka-agy-tools),
[Pi](https://github.com/akasecurity/aka-pi-tools) and
[OpenCode](https://github.com/akasecurity/aka-opencode-tools).

## What it does

Runs on the [Codex CLI](https://developers.openai.com/codex).

| Before a call runs | After a call ran |
|---|---|
| Stops a download piped into a shell | Removes tokens and keys from what any tool returns, such as command output, MCP tools and MCP resources |
| Stops a shell command that writes to a startup file of bash or zsh | |
| Stops a command that deletes your home folder, a system folder or what others have in the shared temp folder | |
| On macOS, stops `pkill` with an option after the pattern: it would match almost every process | |
| Stops a known key or token in a command with `curl`, `wget`, `nc`, `ncat`, `socat` or `fetch`, or in MCP input | |
| Copies work that git has not saved before a git command throws it away, such as `git reset --hard`, and tells the model how to get it back | |

It needs `node` 20.11 or later, or `bun`, on the PATH. With [trufflehog](https://github.com/trufflesecurity/trufflehog)
installed it recognizes more kinds of secrets before a call. Codex runs hooks from a background process that keeps the PATH it started with, so
after you add a folder to your PATH, run `codex app-server daemon restart` or the guard won't find what is in it.

## Install

```bash
codex plugin marketplace add akasecurity/aka-codex-tools
codex plugin add aka-codex-tools@aka-codex-tools
```

**Then trust the hooks, or nothing is checked.** Type `/hooks` in Codex, review the hooks of aka-codex-tools and trust
them. Codex keeps hooks off until you do, asks again after an update that changes one, and `codex exec` skips untrusted
hooks without a message.

Then check it in a terminal. This also suits a script before `codex exec`:

```bash
node ~/.codex/plugins/cache/aka-codex-tools/aka-codex-tools/*/scripts/check.mjs
```

It asks Codex for the state of each hook and gives the guard a command it must block. Exit 0: on. 1: off, with what to do.
2: it could not check. No model and no login needed. Do the same after each update. You can also ask Codex "are the
aka-codex-tools guards on?"; it has to run the check outside its sandbox.

## Optional: keep secrets out of the commands Codex runs

Codex hands every variable you exported to each command it runs, tokens included. A plugin cannot change that, so add
this to `~/.codex/config.toml` yourself:

```toml
[shell_environment_policy]
ignore_default_excludes = false              # drop variables named *KEY*, *SECRET* or *TOKEN*
exclude = ["*PASSWORD*", "*PASSWD*"]
```

It works on Codex 0.177.1 and 0.180.0, with bash and zsh. Good to know:

- It goes by the name only. A password inside `DATABASE_URL` still gets through.
- A command that needs such a variable no longer finds it, for example `gh` with `GITHUB_TOKEN`. A login that the tool
  saved itself is not affected.
- Leave `shell_snapshot` on, as it is by default. With it off, a token exported in your shell startup file comes back.

## A message of your own is blocked?

A longer text that you pass to a command (`mytool send <<'EOF' …`) is checked like a command, unless the command is
known to only write, keep or print it. So a message that mentions `curl … | bash` is stopped. Name your tool in the
environment of Codex: `export CT_TEXT_COMMANDS="mytool send, notes add"`. The interactive Codex runs hooks from a
background process that keeps the environment it started with, so run `codex app-server daemon restart` after that.

The text for a named command is no longer checked, so name only commands that never run what they read. Common shells
and interpreters are ignored on the list. It counts for the command on its own, not in a loop, with its output in a
pipe, or with a variable set in front of it.

## Work that git has not saved

Before `git reset --hard`, `git checkout -- <file>`, `git restore`, `git clean -f` or a forced switch, the guard copies the
files that would be lost into a small repo of their own, `aka-saved` in the git folder of the repo. The command then runs as
usual. No push, clone or `git gc` of your repo takes the copies along. A copy stays for a week, the newest 50 stay longer.

The agent is told the exact command to get a file back. To see or remove the copies yourself:

```bash
git --git-dir="$(git rev-parse --git-common-dir)/aka-saved" for-each-ref refs/saved   # the copies, the newest last
rm -r "$(git rev-parse --git-common-dir)/aka-saved"                                   # remove all of them
```

Not copied:

- files that git ignores, such as `.env`
- a file that git does not know yet and that `git reset --hard` overwrites
- more than 200 MB or 2,000 files at once, or a copy that would take more than 4 seconds
- what `git stash drop` or `git worktree remove` takes away
- work lost by a command inside `bash -c "…"` or a script, or in a folder named through a variable set elsewhere
- a staged version of a file whose content on disk is back at the last commit, or that is gone from disk

A copy keeps the content of a file byte for byte, not exact permissions such as `600`.

## What this does not stop

- A delete of a folder that the command names through a variable, or inside a script it starts.
- A download that is run in another way than through a pipe into a shell: `bash -c "$(curl …)"`, `bash <(curl …)`,
  `curl … | python3`, or a file that is saved first and run then.
- A key or token in a command with another program, such as `ssh`, `gh`, `git push` or `http`.
- In output, secrets of other kinds than these: keys and tokens of Anthropic, AWS, GitHub, GitLab, Google (API
  keys), npm, OpenAI (project keys), Slack and Stripe, webhook secrets, and private keys.
- What Codex writes with its own file tools, a shell startup file included.
- Output that is too deeply nested to check in full. It is passed on, with a warning.
- Secrets in shell commands, their output, and MCP input when [ai-tc](https://github.com/akasecurity/ai-tc) is installed:
  they are left to it. By default ai-tc only warns, so choose block or redact in its setup. On Codex it does not check MCP input.
- Codex's own web search, and input sent later to a command that is already running: Codex runs no hook for them.
- A command, if Codex stops the guard after its 30 seconds: Codex then lets the call run. Every other failure of the guard
  blocks the call.
- Secrets in what you type, in instruction files such as `AGENTS.md`, or in files that Codex writes.
- Secrets in the error of a failed MCP call, and in what a slow command prints before it ends: Codex runs no hook for them.
- Secrets of a kind it does not know, and commands that hide what they do. It is a guardrail, not a sandbox: use Codex's
  sandbox too.

## Development

`node --test 'tests/*.test.mjs'`. The rules come from guard-core, copied to `plugins/aka-codex-tools/hooks/lib`; don't edit that copy.
To change a rule, open an issue here.
