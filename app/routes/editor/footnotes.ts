import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

const LABEL_PATTERN = /^\[\^([^\]\s]+)\]/;
export const FOOTNOTE_ID = "user-content-fn-";
export const FOOTNOTE_MARK_ID = "user-content-fnref-";

interface FootnotePart {
	label: string;
	from: number;
	to: number;
}

export function footnotesOf(state: EditorState) {
	const marks: FootnotePart[] = [];
	const definitions: FootnotePart[] = [];

	syntaxTree(state).iterate({
		enter({ name, from, to }) {
			const isDefinition = name === "FootnoteDefinition";
			if (!isDefinition && name !== "FootnoteReference") return;

			const text = state.sliceDoc(from, to);
			const label = text.match(LABEL_PATTERN)?.[1].toLowerCase() ?? "";
			(isDefinition ? definitions : marks).push({ label, from, to });
			return false;
		},
	});

	const defined = new Set(definitions.map(({ label }) => label));
	const labels = [...new Set(marks.map(({ label }) => label))].filter((label) =>
		defined.has(label),
	);

	return { marks, definitions, labels };
}

export type Footnotes = ReturnType<typeof footnotesOf>;

export function footnoteMark({ labels }: Footnotes, text: string) {
	const label = text.match(LABEL_PATTERN)?.[1].toLowerCase() ?? "";
	const number = labels.indexOf(label) + 1;
	if (number === 0) return null;

	return `<sup><a id="${FOOTNOTE_MARK_ID}${label}" href="#${FOOTNOTE_ID}${label}">${number}</a></sup>`;
}
