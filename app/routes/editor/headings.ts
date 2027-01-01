import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { sectionIdOf } from "@/utils";

const HEADING_MARK_PATTERN = /^#+\s+(?:[\d.]+\s+)?/;
const INLINE_MARK_PATTERN = /[*_`~]/g;

export function headings(state: EditorState) {
	const found: { from: number; title: string; id: string }[] = [];

	syntaxTree(state).iterate({
		enter({ name, from, to }) {
			if (!name.startsWith("ATXHeading")) return;

			const title = state
				.sliceDoc(from, to)
				.replace(HEADING_MARK_PATTERN, "")
				.replaceAll(INLINE_MARK_PATTERN, "");
			found.push({ from, title, id: sectionIdOf(title) });
		},
	});

	return found;
}
