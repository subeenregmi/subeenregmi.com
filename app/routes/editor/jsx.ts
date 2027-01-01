import { type EditorState, Text } from "@codemirror/state";
import { blogComponents } from "@/blogComponents";
import { closestNode } from "./closestNode";
import { componentEnd, FORMULAS } from "./markdownSyntax";

const COMPONENT_START_PATTERN = /^<[A-Za-z]/gm;
const OPEN_TAG_PATTERN = /<(?:[A-Za-z][\w.]*(?:\s[^<]*)?)?$/;
const CODE_NODES = ["FencedCode", "InlineCode", ...FORMULAS];
const CLOSERS: Record<string, string> = { "{": "}", '"': '"', "'": "'" };
export const TEXT_BLOCKS = ["BlockMath", "FencedCode"];

export interface TextRange {
	from: number;
	to: number;
}

export function componentRanges(state: EditorState) {
	const text = state.doc.toString();
	const ranges: TextRange[] = [];

	for (const { index: from } of text.matchAll(COMPONENT_START_PATTERN)) {
		const isNested = from < (ranges.at(-1)?.to ?? 0);
		if (isNested) continue;

		if (closestNode(state, from, 1, TEXT_BLOCKS)) continue;

		const to = componentEnd(text, from);
		if (to !== null) ranges.push({ from, to });
	}

	return ranges;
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

const blank = (text: string) => text.replaceAll(/[^\n]/g, " ");

export function jsxOf(state: EditorState) {
	const blocks = componentRanges(state).map((range) => ({ ...range, end: "" }));
	const { head } = state.selection.main;
	const openTag = openTagAt(state, head);
	const isInBlock = blocks.some(({ from, to }) => from < head && to > head);
	const parts = openTag && !isInBlock ? [...blocks, openTag] : blocks;
	if (parts.length === 0) return null;

	let code = "";
	let last = 0;
	for (const { from, to, end } of parts.sort((a, b) => a.from - b.from)) {
		code += `${blank(state.sliceDoc(last, from))}${state.sliceDoc(from, to)}${end};`;
		last = to;
	}
	code += blank(state.sliceDoc(last));

	const imports = Object.keys(blogComponents).map(
		(tag) => `import ${tag} from "@/components/blog/${folderOf(tag)}";`,
	);
	return Text.of([code, ...imports].join("\n").split("\n"));
}
