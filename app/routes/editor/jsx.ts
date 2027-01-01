import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import { type EditorState, Text } from "@codemirror/state";
import { blogComponents } from "@/blogComponents";
import { closestNode } from "./closestNode";
import { FORMULAS, tagEnd } from "./markdownSyntax";

const START_PATTERN = /<[A-Za-z]|\{/g;
const OPEN_TAG_PATTERN = /<(?:[A-Za-z][\w.]*(?:\s[^<]*)?)?$/;
const COMMENT_PATTERN = /^\{\s*\/\*/;
const LINE_END_PATTERN = /^[ \t]*(?:\n|$)/;
const IMPORT_PATTERN = /^import .*$/gm;
const USES_NAMES_PATTERN = /\{|<[A-Z]/;
const CODE_NODES = ["FencedCode", "InlineCode", "ModuleCode", ...FORMULAS];
const CLOSERS: Record<string, string> = { "{": "}", '"': '"', "'": "'" };
export const PARSE_MS = 200;

export const treeOf = (state: EditorState, to: number) =>
	ensureSyntaxTree(state, to, PARSE_MS) ?? syntaxTree(state);
export const TEXT_BLOCKS = ["BlockMath", "FencedCode"];

export interface TextRange {
	from: number;
	to: number;
}

interface TagRange extends TextRange {
	isBlock: boolean;
}

function expressionEnd(state: EditorState, from: number) {
	const expression = closestNode(state, from, 1, ["Expression"]);
	if (expression?.from !== from) return null;

	const code = state.sliceDoc(from, expression.to);
	return COMMENT_PATTERN.test(code) ? null : expression.to;
}

export function tagRanges(state: EditorState) {
	const text = state.doc.toString();
	const ranges: TagRange[] = [];
	let unfinished = text.length;

	for (const { index: from } of text.matchAll(START_PATTERN)) {
		const isNested = from < (ranges.at(-1)?.to ?? 0);
		if (isNested || closestNode(state, from, 1, CODE_NODES)) continue;

		const isExpression = text[from] === "{";
		const isInTag = isExpression && isOpenTag(text.slice(unfinished, from));
		if (isInTag) continue;

		const to = isExpression ? expressionEnd(state, from) : tagEnd(text, from);
		if (to === null) {
			if (!isExpression) unfinished = from;
			continue;
		}

		const startsLine = from === 0 || text[from - 1] === "\n";
		const endsLine = LINE_END_PATTERN.test(text.slice(to));
		ranges.push({ from, to, isBlock: startsLine && endsLine });
	}

	return ranges;
}

export const moduleNodes = (state: EditorState) =>
	ensureSyntaxTree(state, state.doc.length, PARSE_MS)?.topNode.getChildren(
		"ModuleCode",
	) ?? [];

export const moduleCodeOf = (state: EditorState) =>
	moduleNodes(state)
		.map(({ from, to }) => state.sliceDoc(from, to))
		.join("\n\n")
		.replaceAll(IMPORT_PATTERN, "");

export function withModuleCode(source: string, moduleCode: string) {
	const usesCode = moduleCode !== "" && USES_NAMES_PATTERN.test(source);

	return usesCode ? `${source}\n\n${moduleCode}` : source;
}

function missingEnd(openTag: string) {
	const open: string[] = [];

	for (const character of openTag) {
		const closer = open.at(-1);
		const isInString = closer === '"' || closer === "'";

		if (character === closer) open.pop();
		else if (!isInString && character === ">" && open.length === 0) return null;
		else if (!isInString && character in CLOSERS) open.push(CLOSERS[character]);
	}

	return `${open.reverse().join("")} />`;
}

export function isOpenTag(before: string) {
	const [tag] = before.match(OPEN_TAG_PATTERN) ?? [];

	return tag !== undefined && missingEnd(tag) === " />";
}

export const isAtAttribute = (before: string) =>
	/\s$/.test(before) && isOpenTag(before);

export function openTagAt(state: EditorState, position: number) {
	if (closestNode(state, position, -1, CODE_NODES)) return null;

	const text = state.sliceDoc(0, position);
	const paragraph = text.slice(text.lastIndexOf("\n\n") + 1);
	const [tag] = paragraph.match(OPEN_TAG_PATTERN) ?? [];
	const end = tag && missingEnd(tag);
	if (!tag || !end) return null;

	return { from: position - tag.length, to: position, end };
}

export const folderOf = (tag: string) =>
	tag.charAt(0).toLowerCase() + tag.slice(1);

export const tagOf = (folder: string) =>
	folder.charAt(0).toUpperCase() + folder.slice(1);

const blank = (text: string) => text.replaceAll(/[^\n]/g, " ");

const separated = (gap: string) =>
	`;${blank(gap === "" || gap.startsWith("\n") ? gap : gap.slice(1))}`;

export function jsxOf(state: EditorState) {
	const ranges = [...tagRanges(state), ...moduleNodes(state)];
	const code = ranges.map(({ from, to }) => ({ from, to, end: "" }));
	const { head } = state.selection.main;
	const openTag = openTagAt(state, head);
	const isInside = code.some(({ from, to }) => from < head && to > head);
	const parts = openTag && !isInside ? [...code, openTag] : code;
	if (parts.length === 0) return null;

	let text = "";
	let last = 0;
	for (const { from, to, end } of parts.sort((a, b) => a.from - b.from)) {
		const gap = state.sliceDoc(last, from);
		text += last === 0 ? blank(gap) : separated(gap);
		text += `${state.sliceDoc(from, to)}${end}`;
		last = to;
	}
	text += separated(state.sliceDoc(last));

	const imports = Object.keys(blogComponents).map(
		(tag) => `import ${tag} from "@/components/blog/${folderOf(tag)}";`,
	);
	return Text.of([text, ...imports].join("\n").split("\n"));
}
