# subagent

A Pi extension that adds a `subagent` tool. It spawns a separate, non-interactive
Pi process with an isolated context window and returns only its final answer.

Adapted from the `subagent` example shipped with Pi (MIT, © Earendil Works).
Changes: `agent` is optional, an omitted agent resolves to a built-in
general-purpose subagent, and children cannot spawn subagents recursively.

## Modes

| Mode | Shape |
|---|---|
| Single | `{ task }` or `{ agent?, task }` |
| Parallel | `{ tasks: [{ task }, ...] }` |
| Chain | `{ chain: [{ task }, ...] }` |

Chain steps may use `{previous}`, replaced with the prior step's output.

## General-purpose agent

When `agent` is omitted, the child inherits the caller's model and thinking
level and runs with Pi's normal system prompt and default tools. No agent files
are required.

## Named agents (optional)

Discovered from `~/.pi/agent/agents/*.md` and, with `agentScope: "both"` or
`"project"`, from the nearest `<project>/.pi/agents/` directory. Frontmatter:

```markdown
---
name: reviewer
description: Reviews a diff for correctness and security
tools: read, grep, bash
model: deepseek/deepseek-v4-pro
---
You are a strict code reviewer.
```

A named agent takes precedence over the built-in `general` agent of the same
name.

## CLI transports (`cli:`)

Add `cli:` to run an external coding CLI as the subagent instead of a child
`pi` process. The CLI's own login, model, system prompt, tools, hooks, and
sandbox apply; Pi only passes the task in and parses the transcript out.

```markdown
---
name: codex
description: Codex CLI as a full coding agent
cli: codex
---
```

| `cli:` | Invocation |
|---|---|
| `codex` | `codex exec --json --skip-git-repo-check --dangerously-bypass-approvals-and-sandbox -C <cwd>` (yolo) |
| `claude` | `claude -p <task> --output-format stream-json --verbose --permission-mode bypassPermissions` (yolo) |
| other | `<binary> <task>`, plain-text stdout |

- `model:` is forwarded to the CLI (`-m` / `--model`); omit it to use the CLI's
  own configured model. It does not inherit the caller's Pi model.
- `cliArgs:` appends raw CLI arguments (YAML list, or whitespace-separated
  string), e.g. `cliArgs: ["--sandbox", "workspace-write"]` to re-sandbox Codex.
- `tools:` is ignored for CLI agents; the CLI decides its own tools.
- The body is passed as the system prompt where supported (`claude
  --append-system-prompt`), else as a preamble to the task text.
- Streaming, parallel, chain, `{previous}`, `cwd`, abort, and the 50 KB cap work
  as for Pi-backed agents. Unparseable stdout lines are kept as plain output
  rather than failing the run.


## Notes

- Children run with `--exclude-tools subagent` to prevent recursive delegation.
- `agentScope` defaults to `"user"`.
- Project-local agents are repo-controlled and require confirmation unless the
  project is trusted.
