import type { Root } from "mdast";
import { visit } from "unist-util-visit";

const MAX_LINE_LENGTH = 80;
const BLOCK_START_PATTERN = /^(?:[->#=:]|[+*]\s|\*{3}|`{3}|~{3}|\${2}|\d+[.)])/;

export function wrapProse(source: string, tree: Root) {
	const lineBreaks = new Map<number, string>();

	visit(tree, "paragraph", (paragraph) => {
		const start = paragraph.position?.start.offset ?? 0;
		const end = paragraph.position?.end.offset ?? 0;
		const lineStart = source.lastIndexOf("\n", start - 1) + 1;
		const indent = source.slice(lineStart, start).replaceAll(/[^>]/g, " ");

		const spaces: number[] = [];
		visit(paragraph, "text", (text) => {
			const textStart = text.position?.start.offset ?? 0;
			const textEnd = text.position?.end.offset ?? 0;

			for (let at = textStart; at < textEnd; at++) {
				const startsBlock = BLOCK_START_PATTERN.test(source.slice(at + 1, end));
				if (source[at] === " " && !startsBlock) spaces.push(at);
			}
		});

		for (const line of source.slice(lineStart, end).matchAll(/.+/g)) {
			let from = lineStart + line.index;
			const to = from + line[0].length;

			while (to - from > MAX_LINE_LENGTH) {
				const lineSpaces = spaces.filter(
					(space) => space >= from + indent.length && space < to,
				);
				const lineBreak =
					lineSpaces
						.filter((space) => space - from <= MAX_LINE_LENGTH)
						.at(-1) ?? lineSpaces[0];
				if (lineBreak === undefined) break;

				lineBreaks.set(lineBreak, `\n${indent}`);
				from = lineBreak + 1 - indent.length;
			}
		}
	});

	return source.replaceAll(" ", (space, at) => lineBreaks.get(at) ?? space);
}

export function unwrapProse(source: string, tree: Root) {
	const lineStarts = new Set<number>();

	visit(tree, "paragraph", (paragraph) => {
		visit(paragraph, "text", (text) => {
			const start = text.position?.start.offset ?? 0;
			const end = text.position?.end.offset ?? 0;

			for (const { index } of source.slice(start, end).matchAll(/\n/g)) {
				lineStarts.add(start + index);
			}
		});
	});

	return source.replaceAll(/\n[ \t>]*/g, (lineBreak, at) =>
		lineStarts.has(at) ? " " : lineBreak,
	);
}
