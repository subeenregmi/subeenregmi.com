import { enclosingTag } from "./tagTyping";

const PAIRS: Record<string, [string, string]> = {
	"(": ["( ", " )"],
	")": ["(", ")"],
	b: ["(", ")"],
	"[": ["[ ", " ]"],
	"]": ["[", "]"],
	r: ["[", "]"],
	"{": ["{ ", " }"],
	"}": ["{", "}"],
	B: ["{", "}"],
	">": ["<", ">"],
	a: ["<", ">"],
};
const BRACKET_PATTERN = /^[([{<]/;
const TAG_KEYS = ["t", "<"];

interface TextRange {
	from: number;
	to: number;
}

export interface Surrounding {
	open: TextRange;
	close: TextRange;
}

export const isSurroundTyped = (keys: string) =>
	!TAG_KEYS.includes(keys[0]) || /[>\n]$/.test(keys.slice(1));

export function surroundPair(keys: string): [string, string] {
	if (TAG_KEYS.includes(keys[0])) {
		const tag = keys.slice(1).replace(/[>\n]$/, "");
		const [name] = tag.split(/\s/);

		return [`<${tag}>`, `</${name}>`];
	}

	return PAIRS[keys] ?? [keys, keys];
}

function enclosingBrackets(
	text: string,
	position: number,
	[open, close]: [string, string],
): Surrounding | null {
	let depth = 0;
	let from = position;
	for (; from >= 0; from--) {
		const isOwnClose = from === position;
		if (text[from] === close && !isOwnClose) depth++;
		if (text[from] === open && depth-- === 0) break;
	}
	if (from < 0) return null;

	depth = 0;
	for (let to = from; to < text.length; to++) {
		if (text[to] === open) depth++;
		if (text[to] === close && --depth === 0) {
			return {
				open: { from, to: from + 1 },
				close: { from: to, to: to + 1 },
			};
		}
	}

	return null;
}

function enclosingQuotes(
	text: string,
	position: number,
	quote: string,
): Surrounding | null {
	const lineStart = text.lastIndexOf("\n", position - 1) + 1;
	const lineEnd = `${text}\n`.indexOf("\n", position);
	const marks: number[] = [];
	for (let at = lineStart; at < lineEnd; at++) {
		if (text[at] === quote && text[at - 1] !== "\\") marks.push(at);
	}

	for (let index = 0; index + 1 < marks.length; index += 2) {
		const [from, to] = marks.slice(index, index + 2);
		if (to < position) continue;

		return { open: { from, to: from + 1 }, close: { from: to, to: to + 1 } };
	}

	return null;
}

export function surroundingAt(text: string, position: number, key: string) {
	if (TAG_KEYS.includes(key)) return enclosingTag(text, position);

	const pair = PAIRS[key];
	if (!pair) return enclosingQuotes(text, position, key);

	const brackets: [string, string] = [pair[0].trim(), pair[1].trim()];
	const found = enclosingBrackets(text, position, brackets);
	if (!found || !BRACKET_PATTERN.test(key)) return found;

	const { open, close } = found;
	const inner = text.slice(open.to, close.from);
	const before = inner.length - inner.trimStart().length;
	const after = inner.trim() === "" ? 0 : inner.length - inner.trimEnd().length;
	return {
		open: { from: open.from, to: open.to + before },
		close: { from: close.from - after, to: close.to },
	};
}
