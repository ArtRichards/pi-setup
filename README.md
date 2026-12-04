# pi-setup

My [Pi coding agent](https://github.com/earendil-works/pi) configuration: a general-purpose
`subagent` tool plus the model/settings files I use.

## What's here

| Path | Purpose |
|---|---|
| `extensions/subagent/` | Custom `subagent` tool — delegate a task to an isolated Pi process, or to the Claude Code / Codex CLI. No predefined agents required. |
| `agents/` | Agent definitions installed to `~/.pi/agent/agents/`: `claude` and `codex` run the external CLIs as subagents. |
| `settings.json` | Default provider/model/thinking level and enabled models. |
| `models.json` | Custom provider catalog (DeepSeek). Edit or delete if you don't use it. |
| `install.sh` | Copies the config above into your Pi agent dir, moving anything it replaces to `.backups/`. |

**Not in this repo, by design:** `auth.json` (API keys), `sessions/` (conversation
history), `models-store.json`, and the installed `pi` binary/`install/` tree. Never
commit those.

## Install

Requires Pi 1.8+ (`pi --version`).

```bash
git clone https://github.com/ArtRichards/pi-setup.git
cd pi-setup
./install.sh
```

The installer writes to `${PI_AGENT_DIR:-$HOME/.pi/agent}`. Existing
`settings.json`, `models.json`, `extensions/subagent/`, and same-named agent
files are moved to `$PI_AGENT_DIR/.backups/<name>.bak-<timestamp>` first — kept
outside `extensions/` so Pi never tries to load a stale extension copy.
Authenticate separately — this repo never contains keys:

```bash
pi auth login deepseek    # or your provider
```

Then run `/reload` in an active Pi session, or restart Pi.

> If you don't use DeepSeek, skip `models.json` and adjust `settings.json`
> (`defaultProvider`, `defaultModel`, `enabledModels`) to your provider before
> installing.

## The `subagent` tool

It spawns a separate, non-interactive Pi process (`pi --mode json -p --no-session`)
with an isolated context window and returns only its final answer.

### General-purpose (default)

Omit `agent` and the child runs with Pi's normal system prompt, inheriting your
current model and thinking level, with the default tool set:

```jsonc
// single
{ "task": "Find every TODO in src/ and summarize them by file." }

// parallel
{ "tasks": [
  { "task": "Audit auth code for injection risks." },
  { "task": "List missing test coverage in src/api/." }
] }

// chain — {previous} is replaced with the prior step's output
{ "chain": [
  { "task": "Read src/parser.ts and explain the data flow." },
  { "task": "Using this context, propose edge-case tests:\n{previous}" }
] }
```

Children are spawned with `--exclude-tools subagent`, so subagents can't
recursively spawn more subagents.

### Named agents (optional)

If you later want reusable roles, drop Markdown files into
`~/.pi/agent/agents/*.md` (or `<project>/.pi/agents/*.md` with
`agentScope: "both"`):

```markdown
---
name: reviewer
description: Reviews a diff for correctness and security
tools: read, grep, bash
model: deepseek/deepseek-v4-pro
---
You are a strict code reviewer. Report only actionable findings.
```

Then call `{ "agent": "reviewer", "task": "Review the staged diff." }`. A file
named `general.md` overrides the built-in general-purpose agent.

### Agents that are the Claude Code or Codex CLI

Add `cli:` to an agent file and the subagent runs that CLI instead of a child
Pi process. The CLI brings its own login, model, system prompt, hooks, and
sandbox — Pi never proxies the provider, and you never log in to Anthropic or
OpenAI inside Pi. The two agents in `agents/` do exactly this:

```markdown
---
name: codex
description: Delegate to the Codex CLI (ChatGPT plan) as a full coding agent
cli: codex
---
```

```jsonc
{ "agent": "codex", "task": "Port the parser tests to the new API." }
{ "tasks": [
  { "agent": "claude", "task": "Review src/auth for injection risks." },
  { "agent": "codex",  "task": "Add missing tests for src/auth." }
] }
```

Transports:

| `cli:` | Invocation | Notes |
|---|---|---|
| `codex` | `codex exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox -C <cwd> [task]` | Yolo: no approval prompts, no sandbox. A delegated, single-shot worker has nobody to answer an approval prompt. |
| `claude` | `claude -p <task> --output-format stream-json --verbose` | Uses Claude Code's own permission config; add `cliArgs: --permission-mode bypassPermissions` for yolo. |
| anything else | `<binary> <task>` | Assumed plain-text stdout. |

- `model:` is passed to the CLI (`-m` / `--model`); omit it to use the CLI's
  own configured model. It does **not** inherit the caller's Pi model.
- `cliArgs:` appends raw CLI arguments (YAML list, or whitespace-separated
  string). Example: `cliArgs: ["--sandbox", "workspace-write"]` restores a
  Codex sandbox.
- The agent body becomes the CLI's system prompt where the CLI supports it
  (Claude Code: `--append-system-prompt`), and a preamble to the task text for
  Codex.
- Streaming, parallel, chain, `{previous}`, cwd, and the 50 KB cap all work the
  same as for Pi-backed agents.
- Usage/cost are shown when the CLI reports them (Claude Code reports
  `total_cost_usd`; Codex reports tokens only).


## Credits

`extensions/subagent/` is adapted from the `subagent` example shipped with Pi
(MIT, © Earendil Works). Changes: optional `agent`, built-in general-purpose
fallback, and recursion guard.

## License

MIT — see [LICENSE](LICENSE).
