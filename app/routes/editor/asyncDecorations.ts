import { syntaxTree } from "@codemirror/language";
import { type Range, StateEffect, StateField } from "@codemirror/state";
import {
	Decoration,
	type DecorationSet,
	EditorView,
	ViewPlugin,
} from "@codemirror/view";

export function asyncDecorations(
	fetchRanges: (view: EditorView) => Promise<Range<Decoration>[]>,
	delayMs: number,
) {
	const setDecorations = StateEffect.define<DecorationSet>();

	const decorations = StateField.define<DecorationSet>({
		create: () => Decoration.none,
		update(value, { changes, effects }) {
			const found = effects.find((effect) => effect.is(setDecorations));

			return found ? found.value : value.map(changes);
		},
		provide: (field) => EditorView.decorations.from(field),
	});

	const show = async (view: EditorView) => {
		const { doc } = view.state;
		const ranges = await fetchRanges(view);
		if (view.state.doc !== doc) return;

		const effects = setDecorations.of(Decoration.set(ranges, true));
		view.dispatch({ effects });
	};

	const reader = ViewPlugin.define((view) => {
		let timer: ReturnType<typeof setTimeout>;
		const showSoon = () => {
			clearTimeout(timer);
			timer = setTimeout(() => show(view).catch(() => {}), delayMs);
		};
		showSoon();

		return {
			update({ docChanged, startState, state }) {
				const hasNewTree = syntaxTree(startState) !== syntaxTree(state);
				if (docChanged || hasNewTree) showSoon();
			},
			destroy: () => clearTimeout(timer),
		};
	});

	return [decorations, reader];
}
