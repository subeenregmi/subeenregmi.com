import {
	type Completion,
	type CompletionContext,
	type CompletionResult,
	snippet,
	startCompletion,
} from "@codemirror/autocomplete";
import { LSPPlugin } from "@codemirror/lsp-client";
import type { EditorView } from "@codemirror/view";

export const PROPERTY = 5;
const COLOR = 16;
const BEFORE_LABEL = 40;
export const LOWEST_BOOST = -99;
const REACT_PROPS = ["children?", "key?", "ref?"];
const WORD_PATTERN = /[\w$-]*$/;
const TRIGGER_PATTERN = /[.<"'`/@:\s]$/;
const ATTRIBUTE_PATTERN = /<[A-Za-z][\w.]*(?:\s[^<]*)?\s$/;
const MAX_TAG_LENGTH = 2000;

interface Position {
	line: number;
	character: number;
}

interface CodeCompletion extends Completion {
	color?: string;
}

interface Markdown {
	kind: "markdown";
	value: string;
}

export interface Suggestion {
	label: string;
	kind?: number;
	insertText?: string;
	filterText?: string;
	sortText?: string;
	detail?: string;
	documentation?: string | Markdown;
	labelDetails?: { description?: string };
	additionalTextEdits?: {
		range: { start: Position; end: Position };
		newText: string;
	}[];
	textEdit?: { newText: string; range: { start: Position } };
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

	return ATTRIBUTE_PATTERN.test(before) && state.sliceDoc(to, to + 1) !== "=";
}

const applySuggestion =
	(plugin: LSPPlugin, suggestion: Suggestion) =>
	async (view: EditorView, _: Completion, from: number, to: number) => {
		const { kind, label, insertText = label, textEdit } = suggestion;
		const insert = textEdit?.newText ?? insertText;
		const isAttribute = kind === PROPERTY && isNewAttribute(view, from, to);
		const end = from + insert.length;
		view.dispatch({
			changes: { from, to, insert },
			selection: { anchor: end },
			userEvent: "input.complete",
		});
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

function documentationElement(plugin: LSPPlugin, text: string | Markdown) {
	const element = document.createElement("div");
	element.className = "cm-lsp-documentation";
	element.innerHTML = plugin.docToHTML(text);

	return element;
}

const showDetails = (plugin: LSPPlugin, suggestion: Suggestion) => async () => {
	const { detail, documentation } = await fetchDetails(plugin, suggestion);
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

export const colorSquares = [
	{
		position: BEFORE_LABEL,
		render({ color }: CodeCompletion) {
			if (!color) return null;

			const square = document.createElement("span");
			square.className = "cm-color";
			square.style.backgroundColor = color;

			return square;
		},
	},
];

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
		{ isIncomplete?: boolean; items: Suggestion[] } | null
	>("textDocument/completion", {
		position: plugin.toPosition(pos),
		textDocument: { uri: plugin.uri },
		context: { triggerKind: 1 },
	});
	if (!answer || answer.items.length === 0) return null;

	const { items, isIncomplete } = answer;
	const start = items[0].textEdit?.range.start;
	return {
		from: start ? plugin.fromPosition(start) : word.from,
		options: items.filter(isWanted).map(
			(item): CodeCompletion => ({
				label: item.filterText ?? item.label.replace(/\?$/, ""),
				detail: item.labelDetails?.description ?? item.detail,
				sortText: item.sortText,
				boost: REACT_PROPS.includes(item.label) ? LOWEST_BOOST : undefined,
				apply: applySuggestion(plugin, item),
				info: showDetails(plugin, item),
				color: item.kind === COLOR ? String(item.documentation) : undefined,
			}),
		),
		validFor: isIncomplete ? undefined : /^[\w$-]*$/,
	};
}
