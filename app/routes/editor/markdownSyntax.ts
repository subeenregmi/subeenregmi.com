import { jsxLanguage } from "@codemirror/lang-javascript";
import { foldNodeProp, StreamLanguage } from "@codemirror/language";
import { stexMath } from "@codemirror/legacy-modes/mode/stex";
import { EditorState, Prec } from "@codemirror/state";
import { parseMixed } from "@lezer/common";
import type { MarkdownConfig } from "@lezer/markdown";
import { closestNode } from "./closestNode";

export const VOID_ELEMENTS = [
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"source",
	"track",
	"wbr",
];

export const FORMULAS = ["BlockMath", "InlineMath"];
const JSX_NODES = ["Expression", "ModuleCode", "OpenTag"];

const latex = StreamLanguage.define(stexMath);

const MODULE_CODE_PATTERN = /^(?:import|export) /;
const MATH_FENCE_PATTERN = /^\s*\$\$+[^$]*$/;
const MATH_FENCE_END_PATTERN = /^\s*\$\$+\s*$/;
const CITATION_PATTERN = /^\\cite\{[^}\n]*\}/;
const FOOTNOTE_PATTERN = /^\[\^[^\]\s]+\]/;
const FOOTNOTE_DEFINITION_PATTERN = /^\[\^[^\]\s]+\]:/;
const INDENTED_PATTERN = /^(?: {4}|\t)/;
const INLINE_MATH_PATTERN = /^(\$+)[^$]+\1(?!\$)/;

const BRACES = Array.from({ length: 4 }).reduce<string>(
	(inner) => `\\{(?:[^{}]|${inner})*\\}`,
	"(?!)",
);
export const TAG = `<(/?)([A-Za-z][\\w.-]*)(?:"[^"]*"|'[^']*'|${BRACES}|[^<>"'{}])*>`;
const OPEN_TAG_PATTERN = new RegExp(`^(?!</)${TAG}`);
const EXPRESSION_PATTERN = new RegExp(`^${BRACES}`);

const hasOpenBracket = (code: string) =>
	(code.match(/[([{]/g)?.length ?? 0) > (code.match(/[)\]}]/g)?.length ?? 0);

export const mdxSyntax: MarkdownConfig = {
	remove: ["HTMLBlock", "IndentedCode"],
	props: [foldNodeProp.add({ ModuleCode: () => null, Paragraph: () => null })],
	wrap: parseMixed(({ name, from, to }) => {
		const overlay = [{ from, to }];
		if (JSX_NODES.includes(name)) {
			return { parser: jsxLanguage.parser, overlay };
		}

		return FORMULAS.includes(name) ? { parser: latex.parser, overlay } : null;
	}),
	defineNodes: [
		{ name: "ModuleCode", block: true },
		{ name: "BlockMath", block: true },
		{ name: "FootnoteDefinition", block: true },
		"Expression",
		"OpenTag",
		"InlineMath",
		"Citation",
		"FootnoteReference",
	],
	parseBlock: [
		{
			name: "ModuleCode",
			before: "LinkReference",
			parse(context, line) {
				const isTopLevel = context.depth === 1;
				if (!isTopLevel || !MODULE_CODE_PATTERN.test(line.text)) return false;

				const start = context.lineStart;
				let code = line.text;
				while (context.nextLine()) {
					const isBlank = line.text.trim() === "";
					if (isBlank && !hasOpenBracket(code)) break;

					code += `\n${line.text}`;
				}

				const end = start + code.trimEnd().length;
				context.addElement(context.elt("ModuleCode", start, end));
				return true;
			},
		},
		{
			name: "FootnoteDefinition",
			before: "LinkReference",
			parse(context, line) {
				if (!FOOTNOTE_DEFINITION_PATTERN.test(line.text)) return false;

				const start = context.lineStart;
				const lines = [line.text];

				while (context.nextLine()) {
					const isBlank = line.text.trim() === "";
					const isNext = FOOTNOTE_DEFINITION_PATTERN.test(line.text);
					const continues = INDENTED_PATTERN.test(context.peekLine());
					if (isNext || (isBlank && !continues)) break;

					lines.push(line.text);
				}

				const text = lines.join("\n");
				const content = context.parser.parseInline(text, start);
				context.addElement(
					context.elt(
						"FootnoteDefinition",
						start,
						start + text.length,
						content,
					),
				);
				return true;
			},
			endLeaf: (_, line) => FOOTNOTE_DEFINITION_PATTERN.test(line.text),
		},
		{
			name: "BlockMath",
			before: "FencedCode",
			parse(context, line) {
				if (!MATH_FENCE_PATTERN.test(line.text.slice(line.pos))) return false;

				const start = context.lineStart + line.pos;
				let end = context.lineStart + line.text.length;

				while (context.nextLine()) {
					end = context.lineStart + line.text.length;

					if (MATH_FENCE_END_PATTERN.test(line.text)) {
						context.nextLine();
						break;
					}
				}

				context.addElement(context.elt("BlockMath", start, end));
				return true;
			},
			endLeaf: (_, line) => MATH_FENCE_PATTERN.test(line.text.slice(line.pos)),
		},
	],
	parseInline: [
		{
			name: "OpenTag",
			before: "HTMLTag",
			parse(context, _, start) {
				const text = context.slice(start, context.end);
				const length = text.match(OPEN_TAG_PATTERN)?.[0].length;
				if (!length) return -1;

				return context.addElement(
					context.elt("OpenTag", start, start + length),
				);
			},
		},
		{
			name: "Expression",
			before: "Escape",
			parse(context, _, start) {
				const text = context.slice(start, context.end);
				const length = text.match(EXPRESSION_PATTERN)?.[0].length;
				if (!length) return -1;

				return context.addElement(
					context.elt("Expression", start, start + length),
				);
			},
		},
		{
			name: "FootnoteReference",
			before: "Link",
			parse(context, _, start) {
				const text = context.slice(start, context.end);
				const length = text.match(FOOTNOTE_PATTERN)?.[0].length;
				if (!length) return -1;

				return context.addElement(
					context.elt("FootnoteReference", start, start + length),
				);
			},
		},
		{
			name: "Citation",
			before: "Escape",
			parse(context, _, start) {
				const text = context.slice(start, context.end);
				const length = text.match(CITATION_PATTERN)?.[0].length;
				if (!length) return -1;

				return context.addElement(
					context.elt("Citation", start, start + length),
				);
			},
		},
		{
			name: "InlineMath",
			after: "InlineCode",
			parse(context, _, start) {
				const text = context.slice(start, context.end);
				const length = text.match(INLINE_MATH_PATTERN)?.[0].length;
				if (!length) return -1;

				return context.addElement(
					context.elt("InlineMath", start, start + length),
				);
			},
		},
	],
};

const TAG_PATTERN = new RegExp(TAG, "y");

export function tagEnd(text: string, start: number) {
	let openTags = 0;

	for (let at = start; at !== -1; at = text.indexOf("<", at)) {
		TAG_PATTERN.lastIndex = at;
		const tag = TAG_PATTERN.exec(text);

		if (!tag) {
			at++;
			continue;
		}

		at += tag[0].length;

		const isClosing = tag[1] === "/";
		const isSelfClosing = tag[0].endsWith("/>");
		if (isClosing) openTags--;
		else if (!isSelfClosing) openTags++;

		if (openTags === 0) return at;
	}

	return null;
}

const mdxComment = { commentTokens: { block: { open: "{/*", close: "*/}" } } };

export const mdxComments = Prec.high(
	EditorState.languageData.of((state, position) => {
		const nested = ["Expression", "FencedCode", "ModuleCode"];

		return closestNode(state, position, 1, nested) ? [] : [mdxComment];
	}),
);
