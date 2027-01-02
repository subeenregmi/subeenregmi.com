import type { EditorState } from "@codemirror/state";
import { type EditorView, hoverTooltip } from "@codemirror/view";
import { closestNode } from "./closestNode";
import { fetchJsonOrFail } from "./fetchJson";
import { fetchReferences } from "./hints";
import { FORMULAS } from "./markdownSyntax";
import { openPostUri } from "./openPost";
import { isPaper } from "./paperSource";

const CITATION_PATTERN = /\\cite\{([^}\n]*)\}/g;
export const OPEN_CITATION_PATTERN = /\\cite\{[^}\n]*$/;
const BIBTEX_KEY_PATTERN = /^@\w+\s*\{\s*([^,\s]+)/;
const UNCITED_NODES = [
	...FORMULAS,
	"Expression",
	"FencedCode",
	"InlineCode",
	"ModuleCode",
	"OpenTag",
];

const keysOf = (list: string) =>
	list
		.split(",")
		.map((key) => key.trim())
		.filter((key) => key !== "");

export function citedKeys(state: EditorState) {
	const citations = [...state.doc.toString().matchAll(CITATION_PATTERN)];
	const keys = citations
		.filter(({ index }) => !closestNode(state, index, 1, UNCITED_NODES))
		.flatMap(([, list]) => keysOf(list));

	return [...new Set(keys)];
}

export const withNumbers = (source: string, cited: string[]) =>
	source.replaceAll(CITATION_PATTERN, (citation, list: string) => {
		const numbers = keysOf(list)
			.map((key) => cited.indexOf(key) + 1)
			.sort((a, b) => a - b);
		if (numbers.includes(0)) return citation;

		const links = numbers.map(
			(number) => `<a href='#reference-${number}'>${number}</a>`,
		);

		return `<cite>[${links.join(", ")}]</cite>`;
	});

export async function addPaper(
	view: EditorView,
	entry: string,
	placeholder: string,
	onProblem: (message: string) => void,
) {
	try {
		const uri = openPostUri();
		if (uri === "") throw new Error("the post needs a title first");

		const { key } = await fetchJsonOrFail(`/api/papers/${uri}`, {
			method: "POST",
			body: entry,
		});

		const from = view.state.doc.toString().indexOf(placeholder);
		if (from < 0) return;

		const to = from + placeholder.length;
		view.dispatch({ changes: { from, to, insert: key } });
	} catch (error) {
		onProblem((error as Error).message);
	}
}

export function pastePaper(
	view: EditorView,
	text: string,
	onProblem: (message: string) => void,
) {
	const { state } = view;
	const { from, to, head } = state.selection.main;
	const before = state.sliceDoc(state.doc.lineAt(head).from, head);
	if (!OPEN_CITATION_PATTERN.test(before)) return false;

	const entry = text.trim();
	const placeholder = entry.match(BIBTEX_KEY_PATTERN)?.[1] ?? entry;
	if (!isPaper(entry)) return false;

	view.dispatch({
		changes: { from, to, insert: placeholder },
		selection: { anchor: from + placeholder.length },
	});
	addPaper(view, entry, placeholder, onProblem);
	return true;
}

export const paperHint = hoverTooltip(async ({ state }, position) => {
	const citation = closestNode(state, position, 1, ["Citation"]);
	if (!citation) return null;

	const keys = keysOf(state.sliceDoc(citation.from, citation.to).slice(6, -1));
	const { papers } = await fetchReferences();
	const summaries = keys.map(
		(key) =>
			papers.find((paper) => paper.key === key)?.summary ??
			`There is no paper named "${key}"`,
	);

	return {
		pos: citation.from,
		end: citation.to,
		above: true,
		create() {
			const dom = document.createElement("div");
			dom.className = "cm-hint";
			dom.textContent = summaries.join("\n");

			return { dom };
		},
	};
});
