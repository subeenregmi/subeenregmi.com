import {
	type Completion,
	type CompletionContext,
	type CompletionResult,
	snippet,
	startCompletion,
} from "@codemirror/autocomplete";
import { LSPPlugin } from "@codemirror/lsp-client";
import type { EditorView } from "@codemirror/view";
import { isAtAttribute } from "./jsx";
import { matchedLetters } from "./matching";

export const PROPERTY = 5;
const COLOR = 16;
const FILE = 17;
const SNIPPET = 2;
const FOLDER = 19;
const KIND_MARKS: Record<number, string> = {
	2: "ƒ",
	3: "ƒ",
	5: "▪",
	6: "𝑥",
	7: "◆",
	8: "◇",
	9: "▫",
	10: "▪",
	12: "·",
	13: "◇",
	14: "⌘",
	[FILE]: "▤",
	[FOLDER]: "▸",
	20: "·",
	21: "𝑥",
	22: "◇",
	25: "◇",
};
const BEFORE_LABEL = 40;
const LAST_FIELD = "#{9}";
const WORD_PATTERN = /[\w$-]*$/;
const TRIGGER_PATTERN = /[.<"'`/@:\s]$/;
const MAX_TAG_LENGTH = 2000;

interface Position {
	line: number;
	character: number;
}

interface CodeCompletion extends Completion {
	color?: string;
	kind?: number;
}

export interface Markdown {
	kind: "markdown";
	value: string;
}

export interface Suggestion {
	label: string;
	kind?: number;
	insertText?: string;
	insertTextFormat?: number;
	filterText?: string;
	detail?: string;
	documentation?: string | Markdown;
	labelDetails?: { description?: string };
	additionalTextEdits?: {
		range: { start: Position; end: Position };
		newText: string;
	}[];
	textEdit?: { newText: string; range: { start: Position; end: Position } };
}

export const isImported = ({ labelDetails }: Suggestion) =>
	labelDetails?.description !== undefined;

const fetchDetails = (plugin: LSPPlugin, suggestion: Suggestion) =>
	plugin.client.request<Suggestion, Suggestion>(
		"completionItem/resolve",
		suggestion,
	);

function valueSnippet({ detail = "" }: Suggestion) {
	const type = detail.split(/\?:|:/).slice(1).join(":");
	if (/^\s*boolean\b/.test(type)) return "";

	return /\bstring\b|^\s*"/.test(type) ? '="#{}"' : "={#{}}";
}

function isNewAttribute({ state }: EditorView, from: number, to: number) {
	const before = state.sliceDoc(Math.max(0, from - MAX_TAG_LENGTH), from);

	return isAtAttribute(before) && state.sliceDoc(to, to + 1) !== "=";
}

const applySuggestion =
	(plugin: LSPPlugin, suggestion: Suggestion, replacedAfter: number) =>
	async (view: EditorView, _: Completion, from: number, cursor: number) => {
		const { kind, label, insertText = label, textEdit } = suggestion;
		const insert = textEdit?.newText ?? insertText;
		const to = cursor + replacedAfter;
		if (suggestion.insertTextFormat === SNIPPET) {
			const fields = insert.replaceAll("$0", LAST_FIELD);
			snippet(fields)(view, null, from, to);
			return;
		}

		const isAttribute = kind === PROPERTY && isNewAttribute(view, from, to);
		const end = from + insert.length;
		view.dispatch({
			changes: { from, to, insert },
			selection: { anchor: end },
			userEvent: "input.complete",
		});
		if (kind === FOLDER) startCompletion(view);
		if (!isAttribute && !isImported(suggestion)) return;

		const inserted = view.state.doc;
		const details = await fetchDetails(plugin, suggestion);
		if (view.state.doc !== inserted) return;

		if (isAttribute) {
			const value = valueSnippet(details);
			snippet(value)(view, null, end, end);
			if (value.startsWith('="')) startCompletion(view);
			return;
		}

		const changes = (details.additionalTextEdits ?? []).map(
			({ range, newText }) => ({
				from: plugin.fromPosition(range.start),
				to: plugin.fromPosition(range.end),
				insert: newText,
			}),
		);
		view.dispatch({ changes });
	};

export function documentationElement(
	plugin: LSPPlugin,
	text: string | Markdown,
) {
	const element = document.createElement("div");
	element.className = "cm-lsp-documentation";
	element.innerHTML = plugin.docToHTML(text);

	return element;
}

const showDetails = (plugin: LSPPlugin, suggestion: Suggestion) => async () => {
	const isPath = suggestion.kind === FILE || suggestion.kind === FOLDER;
	const { detail, documentation } = isPath
		? suggestion
		: await fetchDetails(plugin, suggestion);
	if (!detail && !documentation) return null;

	const element = document.createElement("div");
	if (detail) {
		const signature = `\`\`\`tsx\n${detail}\n\`\`\``;
		const code: Markdown = { kind: "markdown", value: signature };
		element.append(documentationElement(plugin, code));
	}
	if (documentation && suggestion.kind !== COLOR) {
		element.append(documentationElement(plugin, documentation));
	}

	return element;
};

export const showComponent = (view: EditorView, tag: string) => async () => {
	const plugin = LSPPlugin.get(view);
	if (!plugin) return null;

	plugin.client.sync();
	const code = plugin.client.workspace.getFile(plugin.uri)?.doc.toString();
	const line = code
		?.split("\n")
		.findIndex((text) => text.startsWith(`import ${tag} `));
	const answer = await plugin.client.request<
		object,
		{ contents: Markdown } | null
	>("textDocument/hover", {
		position: { line, character: "import ".length },
		textDocument: { uri: plugin.uri },
	});

	return answer && documentationElement(plugin, answer.contents);
};

export function colorSquare(color: string) {
	const square = document.createElement("span");
	square.className = "cm-color";
	square.style.backgroundColor = color;

	return square;
}

function kindMark({ color, kind }: CodeCompletion) {
	if (color) return colorSquare(color);
	if (kind === undefined) return null;

	const mark = document.createElement("span");
	mark.className = "cm-kind";
	mark.textContent = KIND_MARKS[kind] ?? "";

	return mark;
}

export const suggestionLooks = {
	icons: false,
	addToOptions: [{ position: BEFORE_LABEL, render: kindMark }],
};

export async function completeCode(
	context: CompletionContext,
	isWanted: (suggestion: Suggestion) => boolean = () => true,
): Promise<CompletionResult | null> {
	const { view, pos, explicit } = context;
	const plugin = view && LSPPlugin.get(view);
	const word = context.matchBefore(WORD_PATTERN);
	if (!plugin || !word) return null;

	const isTriggered = TRIGGER_PATTERN.test(
		context.state.sliceDoc(word.from - 1, word.from),
	);
	if (word.text === "" && !explicit && !isTriggered) return null;

	plugin.client.sync();
	const answer = await plugin.client.request<
		object,
		{ items: Suggestion[] } | null
	>("textDocument/completion", {
		position: plugin.toPosition(pos),
		textDocument: { uri: plugin.uri },
		context: { triggerKind: 1 },
	});
	if (!answer || answer.items.length === 0) return null;

	const { items } = answer;
	const start = items[0].textEdit?.range.start;
	const endOf = ({ textEdit }: Suggestion) =>
		textEdit ? plugin.fromPosition(textEdit.range.end) : pos;
	const from = start ? plugin.fromPosition(start) : word.from;

	return {
		from,
		options: items.filter(isWanted).map(
			(item): CodeCompletion => ({
				label: item.filterText ?? item.label.replace(/\?$/, ""),
				detail: item.labelDetails?.description ?? item.detail,
				apply: applySuggestion(plugin, item, endOf(item) - pos),
				info: showDetails(plugin, item),
				color: item.kind === COLOR ? String(item.documentation) : undefined,
				kind: item.kind,
			}),
		),
		filter: false,
		getMatch: ({ label }) =>
			(matchedLetters(label, context.state.sliceDoc(from, pos)) ?? []).flatMap(
				(at) => [at, at + 1],
			),
	};
}
