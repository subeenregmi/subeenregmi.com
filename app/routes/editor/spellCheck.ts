import { startCompletion } from "@codemirror/autocomplete";
import { type EditorState, StateEffect, StateField } from "@codemirror/state";
import {
	type Command,
	type EditorView,
	hoverTooltip,
	keymap,
	ViewPlugin,
} from "@codemirror/view";
import { fetchJsonOrFail } from "./fetchJson";
import { treeOf } from "./jsx";
import { setFixes } from "./languageActions";
import { FORMULAS } from "./markdownSyntax";
import type { Misspelling } from "./spelling";

const SPELLING_URL = "/api/spelling";
const CHECK_DELAY_MS = 500;
const HIGHLIGHT = "misspelling";
const UNCHECKED_NODES = [
	...FORMULAS,
	"Citation",
	"CodeBlock",
	"Comment",
	"Entity",
	"Expression",
	"FencedCode",
	"FootnoteReference",
	"HTMLTag",
	"InlineCode",
	"ModuleCode",
	"OpenTag",
	"URL",
];

const setMisspellings = StateEffect.define<Misspelling[]>();

const misspellings = StateField.define<Misspelling[]>({
	create: () => [],
	update(value, { changes, effects }) {
		const found = effects.find((effect) => effect.is(setMisspellings));
		if (found) return found.value;

		return value.flatMap((misspelling) => {
			const from = changes.mapPos(misspelling.from, 1);
			const to = changes.mapPos(misspelling.to, -1);

			return from < to ? [{ ...misspelling, from, to }] : [];
		});
	},
});

const typingAt = StateField.define<number | null>({
	create: () => null,
	update(value, { docChanged, newSelection, selection }) {
		if (docChanged) return newSelection.main.head;

		return selection ? null : value;
	},
});

function shownMisspellings(state: EditorState) {
	const typed = state.field(typingAt);

	return state
		.field(misspellings)
		.filter(({ from, to }) => typed === null || typed < from || typed > to);
}

const misspellingAt = (state: EditorState, position: number) =>
	shownMisspellings(state).find(
		({ from, to }) => from <= position && to >= position,
	);

function proseOf(state: EditorState) {
	const { doc } = state;
	let prose = "";

	treeOf(state, doc.length).iterate({
		enter({ name, from, to }) {
			if (!UNCHECKED_NODES.includes(name)) return;

			prose += doc.sliceString(prose.length, from) + " ".repeat(to - from);
			return false;
		},
	});

	return prose + doc.sliceString(prose.length);
}

async function checkSpelling(view: EditorView) {
	const { state } = view;
	const found: Misspelling[] = await fetchJsonOrFail(SPELLING_URL, {
		method: "POST",
		body: proseOf(state),
	});

	if (view.state.doc !== state.doc) return;
	view.dispatch({ effects: setMisspellings.of(found) });
}

const fixesOf = ({ from, to, suggestions }: Misspelling) => [
	...suggestions.map((insert) => ({
		label: insert,
		apply: (view: EditorView) =>
			view.dispatch({
				changes: { from, to, insert },
				userEvent: "input.fix",
			}),
	})),
	{
		label: "add to words",
		apply: async (view: EditorView) => {
			const word = view.state.sliceDoc(from, to);
			await fetchJsonOrFail(SPELLING_URL, { method: "PUT", body: word });
			await checkSpelling(view);
		},
	},
];

const drawnWords = (view: EditorView) =>
	shownMisspellings(view.state).flatMap(({ from, to }) => {
		const start = view.domAtPos(from, 1);
		const end = view.domAtPos(to, -1);
		const isText = start.node instanceof Text && end.node instanceof Text;
		if (!isText) return [];

		const range = document.createRange();
		range.setStart(start.node, start.offset);
		range.setEnd(end.node, end.offset);
		return range.toString() === view.state.sliceDoc(from, to) ? [range] : [];
	});

const checker = ViewPlugin.define((view) => {
	let timer: ReturnType<typeof setTimeout>;
	const checkSoon = () => {
		clearTimeout(timer);
		timer = setTimeout(
			() => checkSpelling(view).catch(() => {}),
			CHECK_DELAY_MS,
		);
	};
	checkSoon();

	return {
		update({ docChanged }) {
			if (docChanged) checkSoon();

			view.requestMeasure({
				key: HIGHLIGHT,
				read: drawnWords,
				write: (words) =>
					CSS.highlights.set(HIGHLIGHT, new Highlight(...words)),
			});
		},
		destroy() {
			clearTimeout(timer);
			CSS.highlights.delete(HIGHLIGHT);
		},
	};
});

const suggestionsHint = hoverTooltip(
	(view, position) => {
		const misspelling = misspellingAt(view.state, position);
		if (!misspelling) return null;

		return {
			pos: misspelling.from,
			end: misspelling.to,
			above: true,
			create() {
				const dom = document.createElement("div");
				dom.className = "cm-hint cm-spelling";
				dom.textContent = "not in the dictionary";

				for (const { label, apply } of fixesOf(misspelling)) {
					const button = document.createElement("button");
					button.type = "button";
					button.textContent = label;
					button.onmousedown = (event) => event.preventDefault();
					button.onclick = () => apply(view);
					dom.append(button);
				}

				return { dom };
			},
		};
	},
	{
		hideOn: ({ docChanged, effects }) =>
			docChanged || effects.some((effect) => effect.is(setMisspellings)),
	},
);

const showSuggestions: Command = (view) => {
	const { state } = view;
	const misspelling = misspellingAt(state, state.selection.main.head);
	if (!misspelling) return false;

	view.dispatch({ effects: setFixes.of(fixesOf(misspelling)) });
	return startCompletion(view);
};

export const spellCheck = [
	misspellings,
	typingAt,
	checker,
	suggestionsHint,
	keymap.of([{ key: "Mod-.", run: showSuggestions }]),
];
