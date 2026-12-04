/**
 * External CLI transports for the subagent tool.
 *
 * An agent file may declare `cli: claude` or `cli: codex` in its frontmatter.
 * Instead of spawning a child `pi` process, the subagent then runs that CLI's
 * own non-interactive entry point (`claude -p`, `codex exec`) with the CLI's own
 * login, configuration, system prompt, hooks, and sandbox. Pi only transports
 * the task in and the transcript out; it never proxies the model provider.
 *
 * Both CLIs are asked for JSONL output so the tool can stream progress. The
 * parsers below are deliberately tolerant: an unknown event type, a missing
 * field, or a plain-text line never fails the run.
 */

export type KnownCliId = "claude" | "codex";

export const KNOWN_CLI_IDS: readonly KnownCliId[] = ["claude", "codex"];

export function isKnownCliId(value: string): value is KnownCliId {
	return (KNOWN_CLI_IDS as readonly string[]).includes(value);
}

export type CliDisplayItem =
	| { type: "text"; text: string }
	| { type: "toolCall"; name: string; args: Record<string, unknown> };

export interface CliUsageTotals {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	cost: number;
	turns: number;
	contextTokens: number;
}

export interface CliRunState {
	/** Streamed progress, in arrival order: assistant text and tool calls. */
	items: CliDisplayItem[];
	/** Last assistant text, when the CLI reports the run's final answer. */
	finalText?: string;
	model?: string;
	usage: CliUsageTotals;
	/** Fatal error reported by the CLI inside its event stream. */
	errorMessage?: string;
	/** The CLI reported the run as failed (as opposed to exiting nonzero). */
	isError: boolean;
	/** The CLI emitted its terminal result event. */
	sawResult: boolean;
	/** Concatenated non-JSON stdout, used by unknown/generic CLIs. */
	plain: string;
}

export function createCliRunState(): CliRunState {
	return {
		items: [],
		usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, turns: 0, contextTokens: 0 },
		isError: false,
		sawResult: false,
		plain: "",
	};
}

export interface BuildCliInvocationOptions {
	/** CLI id from agent frontmatter (`claude`, `codex`, or any other binary name). */
	cli: string;
	task: string;
	cwd: string;
	/** CLI-native model id, for example `claude-sonnet-5-5` or `gpt-6.2-astra`. */
	model?: string;
	/** Path to a temp file holding the agent's system prompt (Claude Code has a flag for this). */
	systemPromptPath?: string;
	/** Raw system prompt text, for CLIs with no system-prompt flag (Codex). */
	systemPromptText?: string;
	/** Extra raw arguments from agent frontmatter `cliArgs`. */
	cliArgs?: string[];
}

/**
 * Both transports run "yolo": Codex with approvals and sandboxing disabled,
 * Claude Code with `--permission-mode bypassPermissions`. A subagent is a
 * single-shot, already-delegated worker: the delegating session decided to run
 * it and is waiting on its result, so an approval prompt has nobody to answer it
 * and would simply hang until timeout. The caller's own permission boundary is
 * the delegation itself. Override with `cliArgs` if you want a sandbox back.
 */
const CODEX_DEFAULT_ARGS = [
	"exec",
	"--json",
	"--skip-git-repo-check",
	"--dangerously-bypass-approvals-and-sandbox",
];

export function buildCliInvocation(options: BuildCliInvocationOptions): { command: string; args: string[] } {
	const { cli, task, cwd, model, systemPromptPath, systemPromptText, cliArgs = [] } = options;

	if (cli === "claude") {
		const args = [
			"-p",
			task,
			"--output-format",
			"stream-json",
			"--verbose",
			// Same reasoning as Codex below: a delegated single-shot worker has
			// nobody to answer a permission prompt, so the CLI must not ask.
			"--permission-mode",
			"bypassPermissions",
		];
		if (model) args.push("--model", model);
		if (systemPromptPath) args.push("--append-system-prompt", systemPromptPath);
		args.push(...cliArgs);
		return { command: "claude", args };
	}

	if (cli === "codex") {
		const args = [...CODEX_DEFAULT_ARGS, "-C", cwd];
		if (model) args.push("-m", model);
		args.push(...cliArgs);
		// `codex exec` has no system-prompt flag, so an agent prompt becomes a
		// preamble to the task text.
		const preamble = systemPromptText?.trim();
		args.push(preamble ? `${preamble}\n\n---\n\n${task}` : task);
		return { command: "codex", args };
	}

	// Unknown CLI: assume `<binary> <task>` with plain-text stdout.
	return { command: cli, args: [...cliArgs, task] };
}

function asRecord(value: unknown): Record<string, any> | undefined {
	return typeof value === "object" && value !== null ? (value as Record<string, any>) : undefined;
}

function asNumber(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function str(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

function pushText(state: CliRunState, text: unknown): boolean {
	const value = str(text);
	if (!value) return false;
	state.items.push({ type: "text", text: value });
	return true;
}

function pushToolCall(state: CliRunState, name: string, args: unknown): boolean {
	state.items.push({ type: "toolCall", name, args: asRecord(args) ?? {} });
	return true;
}

/** Map a Claude Code tool name to the Pi tool name its arguments resemble. */
function claudeToolName(name: string): string {
	switch (name) {
		case "Bash":
			return "bash";
		case "Read":
			return "read";
		case "Write":
			return "write";
		case "Edit":
		case "NotebookEdit":
			return "edit";
		case "Glob":
			return "find";
		case "Grep":
			return "grep";
		case "LS":
			return "ls";
		default:
			return name;
	}
}

function applyClaudeEvent(state: CliRunState, record: Record<string, any>): boolean {
	switch (record.type) {
		case "system": {
			if (record.subtype !== "init") return false;
			let changed = false;
			if (typeof record.model === "string" && !state.model) {
				state.model = record.model;
				changed = true;
			}
			return changed;
		}
		case "assistant": {
			const message = asRecord(record.message);
			if (!message) return false;
			if (typeof message.model === "string") state.model = message.model;
			let changed = false;
			const content = Array.isArray(message.content) ? message.content : [];
			for (const rawPart of content) {
				const part = asRecord(rawPart);
				if (!part) continue;
				if (part.type === "text") {
					changed = pushText(state, part.text) || changed;
				} else if (part.type === "tool_use") {
					const name = str(part.name) ?? "tool";
					changed = pushToolCall(state, claudeToolName(name), part.input) || changed;
				}
			}
			if (changed) state.usage.turns++;
			return changed;
		}
		case "result": {
			const usage = asRecord(record.usage);
			state.sawResult = true;
			state.usage.input = asNumber(usage?.input_tokens);
			state.usage.output = asNumber(usage?.output_tokens);
			state.usage.cacheRead = asNumber(usage?.cache_read_input_tokens);
			state.usage.cacheWrite = asNumber(usage?.cache_creation_input_tokens);
			state.usage.cost = asNumber(record.total_cost_usd);
			state.usage.turns = asNumber(record.num_turns) || state.usage.turns;
			state.usage.contextTokens = state.usage.input + state.usage.cacheRead + state.usage.cacheWrite;
			if (typeof record.model === "string") state.model = record.model;
			const finalText = str(record.result);
			if (finalText) state.finalText = finalText;
			if (record.is_error === true || record.subtype === "error") {
				state.isError = true;
				state.errorMessage = str(record.result) ?? str(record.api_error_status) ?? "claude reported an error";
			}
			return true;
		}
		case "error": {
			state.isError = true;
			state.errorMessage = str(record.message) ?? str(record.error) ?? "claude reported an error";
			return true;
		}
		default:
			return false;
	}
}

function applyCodexEvent(state: CliRunState, record: Record<string, any>): boolean {
	switch (record.type) {
		case "item.started":
		case "item.completed": {
			const item = asRecord(record.item);
			if (!item) return false;
			const completed = record.type === "item.completed";
			switch (item.type) {
				case "agent_message": {
					if (!completed) return false;
					const text = str(item.text);
					if (!text) return false;
					state.items.push({ type: "text", text });
					state.finalText = text;
					return true;
				}
				case "command_execution": {
					if (completed) return false;
					return pushToolCall(state, "bash", { command: item.command });
				}
				case "file_change":
				case "patch_apply": {
					if (completed) return false;
					return pushToolCall(state, "edit", item.changes ?? item);
				}
				default:
					return false;
			}
		}
		case "turn.completed": {
			const usage = asRecord(record.usage);
			state.sawResult = true;
			state.usage.input = asNumber(usage?.input_tokens);
			state.usage.output = asNumber(usage?.output_tokens);
			state.usage.cacheRead = asNumber(usage?.cached_input_tokens);
			state.usage.cacheWrite = asNumber(usage?.cache_write_input_tokens);
			state.usage.contextTokens = state.usage.input + state.usage.cacheRead;
			state.usage.turns = Math.max(1, state.usage.turns);
			return true;
		}
		case "turn.failed":
		case "error": {
			state.isError = true;
			const error = asRecord(record.error) ?? asRecord(record);
			state.errorMessage = str(error?.message) ?? str(record.message) ?? "codex reported an error";
			return true;
		}
		default:
			return false;
	}
}

/**
 * Feed one stdout line to the parser. Returns true when the state changed and
 * the caller should re-render progress.
 */
export function applyCliLine(state: CliRunState, cli: string, line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed) return false;

	let record: Record<string, any> | undefined;
	if (trimmed.startsWith("{")) {
		try {
			record = asRecord(JSON.parse(trimmed));
		} catch {
			record = undefined;
		}
	}

	if (!record) {
		// Unknown CLI, or a CLI that mixes plain text into stdout.
		state.plain += `${line}\n`;
		return false;
	}

	if (cli === "claude") return applyClaudeEvent(state, record);
	if (cli === "codex") return applyCodexEvent(state, record);
	return false;
}

/** Final answer text: the CLI's reported result, else the last streamed text. */
export function cliFinalText(state: CliRunState): string {
	if (state.finalText) return state.finalText;
	for (let i = state.items.length - 1; i >= 0; i--) {
		const item = state.items[i];
		if (item.type === "text") return item.text;
	}
	return state.plain.trim();
}
