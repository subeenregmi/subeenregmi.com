import { syntaxTree } from "@codemirror/language";
import type { Range } from "@codemirror/state";
import { Decoration, type EditorView } from "@codemirror/view";
import { asyncDecorations } from "./asyncDecorations";
import { fetchJsonOrFail } from "./fetchJson";
import type { ColoredText } from "./highlight";

const DELAY_MS = 40;
const MAX_KNOWN = 200;

const known = new Map<string, Promise<ColoredText[]>>();

function fetchColors(language: string, code: string) {
	const body = JSON.stringify({ language, code });
	const colors: Promise<ColoredText[]> =
		known.get(body) ??
		fetchJsonOrFail("/api/highlight", { method: "POST", body }).catch(() => []);

	known.delete(body);
	known.set(body, colors);
	const [oldest] = known.keys();
	if (known.size > MAX_KNOWN) known.delete(oldest);

	return colors;
}

async function fetchRanges({ state }: EditorView) {
	const blocks: Promise<Range<Decoration>[]>[] = [];

	syntaxTree(state).iterate({
		enter({ name, node }) {
			if (name !== "FencedCode") return;

			const info = node.getChild("CodeInfo");
			const texts = node.getChildren("CodeText");
			const [first] = texts;
			const last = texts.at(-1);
			if (!info || !last) return false;

			const [language] = state.sliceDoc(info.from, info.to).split(" ");
			const code = state.sliceDoc(first.from, last.to);
			const colored = fetchColors(language, code).then((parts) =>
				parts
					.filter(({ from, to }) => from < to)
					.map(({ from, to, color }) =>
						Decoration.mark({
							attributes: { style: `color: ${color}` },
						}).range(first.from + from, first.from + to),
					),
			);
			blocks.push(colored);
			return false;
		},
	});

	return (await Promise.all(blocks)).flat();
}

export const codeColors = asyncDecorations(fetchRanges, DELAY_MS);
