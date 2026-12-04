# pi-setup

My [Pi coding agent](https://github.com/earendil-works/pi) configuration: a general-purpose
`subagent` tool plus the model/settings files I use.

## What's here

| Path | Purpose |
|---|---|
| `extensions/subagent/` | Custom `subagent` tool — delegate a task to an isolated Pi process. No predefined agents required. |
| `settings.json` | Default provider/model/thinking level and enabled models. |
| `models.json` | Custom provider catalog (DeepSeek). Edit or delete if you don't use it. |
| `install.sh` | Copies the config above into your Pi agent dir, backing up anything it replaces. |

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
`settings.json`, `models.json`, and `extensions/subagent/` are backed up with a
timestamp suffix first. Authenticate separately — this repo never contains keys:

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

## Credits

`extensions/subagent/` is adapted from the `subagent` example shipped with Pi
(MIT, © Earendil Works). Changes: optional `agent`, built-in general-purpose
fallback, and recursion guard.

## License

MIT — see [LICENSE](LICENSE).
