import { syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec } from "@codemirror/state";
import { type Command, EditorView, keymap } from "@codemirror/view";
import { isOpenTag, openTagAt } from "./jsx";
import { TAG, tagEnd, VOID_ELEMENTS } from "./markdownSyntax";

const MAX_TAG_LENGTH = 2000;
const TAG_NAME_PATTERN = /<([\w.-]+)(?:\s[^<]*)?$/;
const NEXT_CLOSE_PATTERN = /<\/([\w.-]+)>$/;
const OPEN_NAME_PATTERN = /<\/?[\w.-]*$/;
const NAME_PATTERN = /^[\w.-]*$/;
const WRAPPERS = ["*", "_", "~", "`"];

const insertAround = (
	view: EditorView,
	position: number,
	typed: string,
	after: string,
) =>
	view.dispatch({
		changes: { from: position, insert: `${typed}${after}` },
		selection: { anchor: position + typed.length },
		userEvent: "input.type",
	});

interface TagName {
	name: string;
	tag: string;
	from: number;
	to: number;
	isClosing: boolean;
}

function tagNames(text: string) {
	const names: TagName[] = [];

	for (const match of text.matchAll(new RegExp(TAG, "g"))) {
		const [tag, slash, name] = match;
		const isEmpty = tag.endsWith("/>") || VOID_ELEMENTS.includes(name);
		if (isEmpty) continue;

		const from = match.index + `<${slash}`.length;
		const to = from + name.length;
		names.push({ name, tag, from, to, isClosing: slash === "/" });
	}

	return names;
}

export function enclosingTag(text: string, position: number) {
	const open: TagName[] = [];

	for (const tag of tagNames(text)) {
		if (!tag.isClosing) {
			open.push(tag);
			continue;
		}

		const opened = open.pop();
		const from = tag.from - "</".length;
		const to = from + tag.tag.length;
		const start = opened ? opened.from - "<".length : to;
		if (!opened || start > position || to <= position) continue;

		return {
			open: { from: start, to: start + opened.tag.length },
			close: { from, to },
		};
	}

	return null;
}

function unclosedTag(text: string) {
	const open: string[] = [];

	for (const { name, isClosing } of tagNames(text)) {
		if (!isClosing) open.push(name);
		else if (open.at(-1) === name) open.pop();
	}

	return open.at(-1);
}

function closeTag(view: EditorView, position: number) {
	const { doc } = view.state;
	const start = Math.max(0, position - MAX_TAG_LENGTH);
	const before = doc.sliceString(start, position);

	const name = before.match(TAG_NAME_PATTERN)?.[1];
	const isOpen = isOpenTag(before) && !before.endsWith("/");
	if (!name || !isOpen || VOID_ELEMENTS.includes(name)) return false;

	const tagStart = start + before.lastIndexOf(`<${name}`);
	const text = `${doc.sliceString(tagStart, position)}>${doc.sliceString(position)}`;
	const end = tagEnd(text, 0);
	const closedName = text.slice(0, end ?? 0).match(NEXT_CLOSE_PATTERN)?.[1];
	if (closedName === name) return false;

	insertAround(view, position, ">", `</${name}>`);
	return true;
}

export const closePostTags = EditorView.inputHandler.of(
	(view, from, to, typed) => {
		const { state } = view;
		if (from !== to) return false;

		if (typed === ">" && openTagAt(state, from)) return closeTag(view, from);

		const isClosing = typed === "/" && state.sliceDoc(from - 1, from) === "<";
		const name = isClosing && unclosedTag(state.sliceDoc(0, from - 1));
		if (!name) return false;

		insertAround(view, from, `/${name}>`, "");
		return true;
	},
);

export const closeNestedTags = EditorView.inputHandler.of(
	(view, from, to, typed) => {
		const isBeforeClose = view.state.sliceDoc(to, to + 2) === "</";

		return typed === ">" && from === to && isBeforeClose
			? closeTag(view, from)
			: false;
	},
);

const splitTags: Command = (view) => {
	const { state } = view;
	const { from, to } = state.selection.main;
	const isBetween =
		state.sliceDoc(from - 1, from) === ">" &&
		state.sliceDoc(to, to + 2) === "</";
	const parent = syntaxTree(state).resolveInner(from, -1).parent?.name ?? "";
	if (!isBetween || !parent.startsWith("JSX")) return false;

	const [indent] = state.doc.lineAt(from).text.match(/^\s*/) ?? [""];
	const inner = `\n${indent}\t`;
	view.dispatch({
		changes: { from, to, insert: `${inner}\n${indent}` },
		selection: { anchor: from + inner.length },
		scrollIntoView: true,
		userEvent: "input",
	});
	return true;
};

const continueDocComment: Command = (view) => {
	const { state } = view;
	const { from, to } = state.selection.main;
	const node = syntaxTree(state).resolveInner(from, -1);
	const isInDoc =
		node.name === "BlockComment" &&
		node.to > from &&
		state.sliceDoc(node.from, node.from + 3) === "/**";
	if (!isInDoc) return false;

	const [indent] = state.doc.lineAt(node.from).text.match(/^\s*/) ?? [""];
	const isFirstLine = state.doc.lineAt(node.from).to >= from;
	const isLastLine = state.doc.lineAt(node.to).from <= to;
	const inner = `\n${indent} * `;
	const isOneLine = isFirstLine && isLastLine;
	const rest = state.sliceDoc(to, node.to - 2).trim();
	const insert = isOneLine ? `${inner}${rest}\n${indent} ` : inner;
	view.dispatch({
		changes: { from, to: isOneLine ? node.to - 2 : to, insert },
		selection: { anchor: from + inner.length },
		scrollIntoView: true,
		userEvent: "input",
	});
	return true;
};

const openDocComment = EditorView.inputHandler.of((view, from, to, typed) => {
	const line = view.state.doc.lineAt(from);
	const isOpening =
		typed === "*" &&
		from === to &&
		line.text.trim() === "/*" &&
		from === line.to;
	if (!isOpening) return false;

	insertAround(view, from, "* ", " */");
	return true;
});

export const componentTyping = [
	closeNestedTags,
	openDocComment,
	Prec.high(
		keymap.of([
			{ key: "Enter", run: splitTags },
			{ key: "Enter", run: continueDocComment },
		]),
	),
];

export const wrapSelection = EditorView.inputHandler.of(
	(view, _from, _to, typed) => {
		const { state } = view;
		if (state.selection.main.empty || !WRAPPERS.includes(typed)) return false;

		const wrapped = state.changeByRange(({ from, to }) => ({
			changes: [
				{ from, insert: typed },
				{ from: to, insert: typed },
			],
			range: EditorSelection.range(from + 1, to + 1),
		}));
		view.dispatch(wrapped, { userEvent: "input.type" });
		return true;
	},
);

function pairedNames(text: string, from: number, to: number) {
	const open: TagName[] = [];
	const isChanged = (tag: TagName) => tag.from <= from && tag.to >= to;

	for (const tag of tagNames(text)) {
		if (!tag.isClosing) {
			open.push(tag);
			continue;
		}

		const opened = open.pop();
		if (opened?.name !== tag.name) return null;
		if (isChanged(tag)) return { own: tag, other: opened };
		if (isChanged(opened)) return { own: opened, other: tag };
	}

	return null;
}

export const linkedTags = EditorState.transactionFilter.of((transaction) => {
	const isTyping =
		transaction.isUserEvent("input.type") || transaction.isUserEvent("delete");
	if (!transaction.docChanged || !isTyping) return transaction;

	const edits: { from: number; to: number; insert: string }[] = [];
	transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
		edits.push({ from, to, insert: inserted.toString() });
	});
	const [{ from, to, insert }] = edits;
	const { doc } = transaction.startState;
	const before = doc.sliceString(Math.max(0, from - MAX_TAG_LENGTH), from);
	const isInName =
		edits.length === 1 &&
		NAME_PATTERN.test(insert) &&
		OPEN_NAME_PATTERN.test(before);
	if (!isInName) return transaction;

	const names = pairedNames(doc.toString(), from, to);
	if (!names) return transaction;

	const offset = names.other.from - names.own.from;
	const changes = { from: from + offset, to: to + offset, insert };
	return [transaction, { changes }];
});
