import {
	codeFolding,
	foldable,
	foldEffect,
	foldedRanges,
	unfoldEffect,
} from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { Decoration, type EditorView, WidgetType } from "@codemirror/view";
import { moduleNodes } from "./jsx";

export function foldMark(isOpen: boolean) {
	const mark = document.createElement("button");
	mark.type = "button";
	mark.className = "cm-fold-mark";
	mark.ariaExpanded = String(isOpen);
	mark.ariaLabel = isOpen ? "fold this code" : "unfold this code";

	return mark;
}

export function foldAt(state: EditorState, position: number) {
	const line = state.doc.lineAt(position);

	return foldable(state, line.from, line.to);
}

function foldedAt(state: EditorState, position: number) {
	const line = state.doc.lineAt(position);
	let folded: { from: number; to: number } | null = null;

	foldedRanges(state).between(line.from, line.to, (from, to) => {
		folded = { from, to };
	});

	return folded;
}

class FoldToggle extends WidgetType {
	constructor(readonly isOpen: boolean) {
		super();
	}

	eq(other: FoldToggle) {
		return other.isOpen === this.isOpen;
	}

	toDOM(view: EditorView) {
		const mark = foldMark(this.isOpen);

		mark.addEventListener("mousedown", (event) => event.preventDefault());
		mark.addEventListener("click", () => {
			const position = view.posAtDOM(mark);
			const folded = foldedAt(view.state, position);
			const range = folded ?? foldAt(view.state, position);
			if (!range) return;

			const effect = folded ? unfoldEffect : foldEffect;
			view.dispatch({ effects: effect.of(range) });
		});

		return mark;
	}

	ignoreEvent() {
		return true;
	}
}

export function foldToggle(state: EditorState, position: number) {
	const widget = new FoldToggle(foldedAt(state, position) === null);

	return Decoration.widget({ widget, side: -1 }).range(position);
}

export const moduleFolds = codeFolding();

export function foldModuleCode(view: EditorView) {
	const { state } = view;
	const effects = moduleNodes(state)
		.map(({ from }) => foldAt(state, from))
		.filter((range) => range !== null)
		.map((range) => foldEffect.of(range));

	view.dispatch({ effects });
}
