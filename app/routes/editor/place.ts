import type { EditorView } from "@codemirror/view";
import { BAR_HEIGHT_PX } from "./editorTheme";

export interface Place {
	top: number | null;
	cursor: number | null;
}

export const NO_PLACE: Place = { top: null, cursor: null };

const lettersIn = (text: string) => text.replaceAll(/\s/g, "").length;

export function positionAfter(text: string, letters: number) {
	let position = 0;
	for (let left = letters; position < text.length; position++) {
		if (!/\S/.test(text[position])) continue;
		if (left === 0) break;

		left--;
	}

	return position;
}

export function heightUnderBar({ scrollDOM }: EditorView) {
	const { top } = scrollDOM.getBoundingClientRect();

	return Math.min(Math.max(0, BAR_HEIGHT_PX - top), BAR_HEIGHT_PX);
}

export function placeIn(view: EditorView | null): Place {
	if (!view) return NO_PLACE;

	const { state, contentDOM, hasFocus } = view;
	const lettersBefore = (position: number) =>
		lettersIn(state.sliceDoc(0, position));

	const { left, top } = contentDOM.getBoundingClientRect();
	const barEnd = view.posAtCoords({ x: left, y: BAR_HEIGHT_PX }, false);
	return {
		top: top < 0 ? lettersBefore(barEnd) : null,
		cursor: hasFocus ? lettersBefore(state.selection.main.head) : null,
	};
}

export function placeFrom(
	{ top, cursor }: Place,
	from: string,
	to: string,
): Place {
	const added = lettersIn(to) - lettersIn(from);
	const move = (letters: number | null) =>
		letters === null ? null : Math.max(0, letters + added);

	return { top: move(top), cursor: move(cursor) };
}
