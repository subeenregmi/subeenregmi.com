import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import {
	type ChangeSpec,
	EditorSelection,
	type EditorState,
	type StateCommand,
} from "@codemirror/state";
import { closestNode } from "./closestNode";
import { PARSE_MS, type TextRange } from "./jsx";

const TEXT_BLOCK_PATTERN =
	/^(?:Paragraph|Task|TableCell|(?:ATX|Setext)Heading\d)$/;
const BLOCK_MARKS = ["HeaderMark", "TaskMarker"];
const ITALIC = "Emphasis";
const BOLD = "StrongEmphasis";
const CLOSING_MARKS_PATTERN = /^[*_]+$/;
const EDGE_MARKS_PATTERN = /^[\s*]+|[\s*]+$/g;
const WORD_PATTERN = /[^\s*]/g;
const STARS_BEFORE_PATTERN = /\**$/;
const STARS_AFTER_PATTERN = /^\**/;
const WORD_START_PATTERN = /^[\p{L}\p{N}]/u;

const treeOf = (state: EditorState, to: number) =>
	ensureSyntaxTree(state, to, PARSE_MS) ?? syntaxTree(state);

function emphasisRanges(
	state: EditorState,
	{ from, to }: TextRange,
	nodeName: string,
) {
	const ranges: TextRange[] = [];

	treeOf(state, to).iterate({
		from,
		to,
		enter: (node) => {
			if (node.name === nodeName) ranges.push({ from: node.from, to: node.to });
		},
	});

	return ranges;
}

export function textParts(state: EditorState, selected: TextRange) {
	const parts: TextRange[] = [];

	treeOf(state, selected.to).iterate({
		from: selected.from,
		to: selected.to,
		enter: ({ name, node }) => {
			if (!TEXT_BLOCK_PATTERN.test(name)) return;

			const marks = BLOCK_MARKS.flatMap((mark) => node.getChildren(mark));
			const opening = marks.find(({ from }) => from === node.from);
			const closing = marks.find(({ from }) => from > node.from);
			const from = Math.max(selected.from, opening?.to ?? node.from);
			const to = Math.min(selected.to, closing?.from ?? node.to);

			const text = state.sliceDoc(from, to);
			const words = text.replace(EDGE_MARKS_PATTERN, "");
			const start = from + text.indexOf(words);
			if (words !== "") parts.push({ from: start, to: start + words.length });
			return false;
		},
	});

	return parts;
}

const hasMark = (stars: string, count: number) =>
	count === 1 ? stars.length % 2 === 1 : stars.length >= 2;

function starsAround(state: EditorState, cursor: number) {
	const line = state.doc.lineAt(cursor);
	const before = state.sliceDoc(line.from, cursor);
	const after = state.sliceDoc(cursor, line.to);

	return {
		starsBefore: before.match(STARS_BEFORE_PATTERN)?.[0] ?? "",
		starsAfter: after.match(STARS_AFTER_PATTERN)?.[0] ?? "",
	};
}

const markAround = (state: EditorState, cursor: number) => {
	const mark = closestNode(state, cursor, 1, ["EmphasisMark"]);
	return mark && mark.from < cursor ? mark : null;
};

function cursorPart(state: EditorState, cursor: number) {
	const mark = markAround(state, cursor);
	if (mark) return { from: mark.to, to: mark.to };

	const word = state.wordAt(cursor);
	const isInWord = word && word.from < cursor && word.to > cursor;
	return isInWord ? word : { from: cursor, to: cursor };
}

function typedMarks(
	state: EditorState,
	cursor: number,
	count: number,
): TextRange[] {
	const line = state.doc.lineAt(cursor);
	const before = state.sliceDoc(line.from, cursor);
	const { starsBefore, starsAfter } = starsAround(state, cursor);
	if (!hasMark(starsAfter, count)) return [];

	const to = cursor + count;
	if (hasMark(starsBefore, count)) return [{ from: cursor - count, to }];

	const open = before.lastIndexOf("*".repeat(count));
	const marked = before.slice(open + count);
	const isOpen = open !== -1 && marked.trimStart() === marked;
	const next = state.sliceDoc(cursor + starsAfter.length, line.to);
	const isClosing = !WORD_START_PATTERN.test(next);
	return isOpen && isClosing ? [{ from: line.from + open, to }] : [];
}

const union = (ranges: TextRange[]) => ({
	from: Math.min(...ranges.map(({ from }) => from)),
	to: Math.max(...ranges.map(({ to }) => to)),
});

function partWithMarks(state: EditorState, selected: TextRange, count: 1 | 2) {
	const [nodeName, otherName] = count === 1 ? [ITALIC, BOLD] : [BOLD, ITALIC];
	const crossed = emphasisRanges(state, selected, otherName).filter(
		({ from, to }) =>
			(from < selected.from && to > selected.from && to < selected.to) ||
			(from > selected.from && from < selected.to && to > selected.to),
	);
	const part = union([selected, ...crossed]);

	const isCursor = part.from === part.to;
	const nodes = emphasisRanges(state, part, nodeName);
	const isTyped = isCursor && nodes.length === 0;
	const marked = isTyped ? typedMarks(state, part.from, count) : nodes;

	const isMark = (position: number) =>
		marked.some(({ from, to }) => {
			const isOpening = position >= from && position < from + count;
			return isOpening || (position >= to - count && position < to);
		});
	const isMarked = isCursor
		? marked.some(
				({ from, to }) => from + count <= part.from && to - count >= part.to,
			)
		: [...state.sliceDoc(part.from, part.to).matchAll(WORD_PATTERN)].every(
				({ index }) =>
					marked.some(
						({ from, to }) =>
							from <= part.from + index && to > part.from + index,
					),
			);

	const textBetween = (from: number, to: number) =>
		state
			.sliceDoc(from, to)
			.split("")
			.filter((_, index) => !isMark(from + index))
			.join("");
	const { from, to } = union([part, ...marked]);
	return {
		from,
		to,
		isMarked,
		before: textBetween(from, part.from),
		text: textBetween(part.from, part.to),
		after: textBetween(part.to, to),
	};
}

export const toggleStars =
	(count: 1 | 2): StateCommand =>
	({ state, dispatch }) => {
		const stars = "*".repeat(count);
		const withStars = (text: string) => {
			const words = text.replace(EDGE_MARKS_PATTERN, "");
			return words === ""
				? text
				: text.replace(words, () => `${stars}${words}${stars}`);
		};

		const toggled = state.changeByRange((range) => {
			const { starsAfter } = starsAround(state, range.head);
			const isLeavingMarks =
				range.empty &&
				markAround(state, range.head) !== null &&
				hasMark(starsAfter, count);
			if (isLeavingMarks)
				return { range: EditorSelection.cursor(range.head + count) };

			const atCursor = cursorPart(state, range.head);
			const selected = range.empty ? [atCursor] : textParts(state, range);
			const parts = selected.map((part) => partWithMarks(state, part, count));
			const isMarked = parts.every((part) => part.isMarked);

			const changes: ChangeSpec[] = [];
			const texts: TextRange[] = [];
			let shift = 0;
			for (const { from, to, before, text, after } of parts) {
				const start = isMarked ? withStars(before) : `${stars}${before}`;
				const end = isMarked ? withStars(after) : `${after}${stars}`;
				const insert = `${start}${text}${end}`;
				changes.push({ from, to, insert });

				const textFrom = from + shift + start.length;
				texts.push({ from: textFrom, to: textFrom + text.length });
				shift += insert.length - (to - from);
			}

			const [first] = texts;
			const last = texts.at(-1);
			if (!first || !last) return { range };

			const cursor = first.from + Math.max(range.head - atCursor.from, 0);
			return {
				changes,
				range: range.empty
					? EditorSelection.cursor(cursor)
					: EditorSelection.range(first.from, last.to),
			};
		});

		dispatch(state.update(toggled, { userEvent: "input" }));
		return true;
	};

export const leaveEmphasis: StateCommand = ({ state, dispatch }) => {
	const { head, empty } = state.selection.main;
	const { to } = state.doc.lineAt(head);

	const isBeforeMarks =
		empty &&
		CLOSING_MARKS_PATTERN.test(state.sliceDoc(head, to)) &&
		closestNode(state, head, -1, [ITALIC, BOLD]) !== null;
	if (isBeforeMarks) dispatch(state.update({ selection: { anchor: to } }));
	return false;
};
