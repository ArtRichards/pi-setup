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

## Notes

- Children run with `--exclude-tools subagent` to prevent recursive delegation.
- `agentScope` defaults to `"user"`.
- Project-local agents are repo-controlled and require confirmation unless the
  project is trusted.
