import { startCompletion } from "@codemirror/autocomplete";
import {
	type ChangeSpec,
	EditorSelection,
	type StateCommand,
} from "@codemirror/state";
import type { Command } from "@codemirror/view";
import { tagRanges } from "./jsx";

const TASK_PATTERN = /^\s*(?:[-*+]|\d+[.)]) \[([ xX])\]/;
const LIST_ITEM_PATTERN = /^\s*(?:[-*+]|\d+[.)]) /;
const EMPTY_MARKUP_PATTERN =
	/^(?:(?:[-*+]|\d+[.)]) (?:\[[ xX]\] ?)?|(?:> ?)+)$/;
const STARS_BEFORE_PATTERN = /\**$/;
const STARS_AFTER_PATTERN = /^\**/;
const INDENT_PATTERN = /^\s*/;
const LINE_START_PATTERN = /^\s*(?:(?:[-*+]|\d+[.)]) (?:\[[ xX]\] )?|(?:> ?)*)/;

export const toggleStars =
	(count: 1 | 2): StateCommand =>
	({ state, dispatch }) => {
		const mark = "*".repeat(count);

		const toggled = state.changeByRange(({ from, to }) => {
			const line = state.doc.lineAt(from);
			const before = state.sliceDoc(line.from, from);
			const after = state.sliceDoc(to, state.doc.lineAt(to).to);
			const stars = Math.min(
				before.match(STARS_BEFORE_PATTERN)?.[0].length ?? 0,
				after.match(STARS_AFTER_PATTERN)?.[0].length ?? 0,
			);

			const isMarked = count === 1 ? stars % 2 === 1 : stars >= 2;
			if (isMarked) {
				return {
					changes: [
						{ from: from - count, to: from },
						{ from: to, to: to + count },
					],
					range: EditorSelection.range(from - count, to - count),
				};
			}

			return {
				changes: [
					{ from, insert: mark },
					{ from: to, insert: mark },
				],
				range: EditorSelection.range(from + count, to + count),
			};
		});

		dispatch(state.update(toggled, { userEvent: "input" }));
		return true;
	};

export const insertLink: Command = (view) => {
	view.dispatch(
		view.state.changeByRange(({ from, to }) => {
			const text = view.state.sliceDoc(from, to);
			const cursor = text === "" ? from + "[".length : to + "[](".length;

			return {
				changes: { from, to, insert: `[${text}]()` },
				range: EditorSelection.cursor(cursor),
			};
		}),
	);
	startCompletion(view);
	return true;
};

export const endMarkup: StateCommand = ({ state, dispatch }) => {
	const { head, empty } = state.selection.main;
	const line = state.doc.lineAt(head);
	const isEmptyMarkup = empty && EMPTY_MARKUP_PATTERN.test(line.text);
	if (!isEmptyMarkup) return false;

	const isFirstLine = line.number === 1;
	const followsBlank =
		isFirstLine || state.doc.line(line.number - 1).text === "";
	const insert = followsBlank ? "" : "\n";
	dispatch(
		state.update({
			changes: { from: line.from, to: line.to, insert },
			selection: { anchor: line.from + insert.length },
			userEvent: "input",
		}),
	);
	return true;
};

export const continueAfterTag: StateCommand = ({ state, dispatch }) => {
	const { from, to } = state.selection.main;
	const line = state.doc.lineAt(from);
	const tag = tagRanges(state).find(
		(range) => range.from < line.from && range.to > line.from,
	);
	if (!tag || tag.to > from) return false;

	const { text } = state.doc.lineAt(tag.from);
	const [start] = text.match(LINE_START_PATTERN) ?? [""];
	const nextStart = start
		.replace(/\d+/, (number) => String(Number(number) + 1))
		.replace(/\[[xX]\]/, "[ ]");
	const insert = `${state.lineBreak}${nextStart}`;
	dispatch(
		state.update({
			changes: { from, to, insert },
			selection: { anchor: from + insert.length },
			scrollIntoView: true,
			userEvent: "input",
		}),
	);
	return true;
};

export const toggleTask: StateCommand = ({ state, dispatch }) => {
	const lines = new Set(
		state.selection.ranges.flatMap(({ from, to }) => {
			const first = state.doc.lineAt(from).number;
			const count = state.doc.lineAt(to).number - first + 1;

			return Array.from({ length: count }, (_, index) => first + index);
		}),
	);

	const changes = [...lines].map((number): ChangeSpec => {
		const { from, text } = state.doc.line(number);

		const task = text.match(TASK_PATTERN);
		if (task) {
			const status = from + task[0].length - "x]".length;
			return {
				from: status,
				to: status + 1,
				insert: task[1] === " " ? "x" : " ",
			};
		}

		const item = text.match(LIST_ITEM_PATTERN);
		if (item) return { from: from + item[0].length, insert: "[ ] " };

		const indent = text.match(INDENT_PATTERN)?.[0].length ?? 0;
		return { from: from + indent, insert: "- [ ] " };
	});

	const changeSet = state.changes(changes);
	const selection = state.selection.map(changeSet, 1);
	dispatch(state.update({ changes: changeSet, selection, userEvent: "input" }));
	return true;
};
