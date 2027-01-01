import {
	ensureSyntaxTree,
	foldedRanges,
	syntaxTree,
} from "@codemirror/language";
import {
	EditorState,
	type Extension,
	type Range,
	StateEffect,
	StateField,
} from "@codemirror/state";
import {
	type Command,
	Decoration,
	type DecorationSet,
	EditorView,
	hoverTooltip,
	keymap,
	ViewPlugin,
	WidgetType,
} from "@codemirror/view";
import { HEADING_SIZES } from "@/components/chapterHeading";
import { citedKeys, withNumbers } from "./citing";
import { closestNode } from "./closestNode";
import { LIST_ITEM_PADDING_PX } from "./editorTheme";
import { foldAt, foldToggle } from "./folds";
import { FOOTNOTE_ID, footnoteMark, footnotesOf } from "./footnotes";
import {
	moduleCodeOf,
	openTagAt,
	PARSE_MS,
	TEXT_BLOCKS,
	type TextRange,
	tagRanges,
	withModuleCode,
} from "./jsx";
import { FORMULAS } from "./markdownSyntax";
import type { RenderedBlocks } from "./renderedBlocks";
import { type Block, blockGaps, gapBetween, measureGaps } from "./spacing";

const LIST_INDENT_REM = 2;
const HEADING_PATTERN = /^(?:ATX|Setext)Heading(\d)$/;
const NUMBER_PATTERN = /^(#+\s+)([\d.]+\s+)/;
const LIST_PATTERN = /List$/;

const LIST_ITEM_PATTERN = /^\s*(?:[-*+]|\d+[.)]) /;

const BLOCKS_WITH_LIVE_RESULT = ["BlockMath", "Component", "Image"];
const RENDERED_BLOCKS = ["BlockMath", "FencedCode", "HorizontalRule", "Table"];
const HIDDEN_MARKS = ["CodeMark", "EmphasisMark", "StrikethroughMark"];
const INLINE_SOURCES = [
	"Citation",
	"Expression",
	"HTMLTag",
	"InlineMath",
	"OpenTag",
];

interface Preview {
	blocks: Block[];
	decorations: DecorationSet;
	markers: DecorationSet;
	hiddenBlocks: TextRange[];
}

class RenderedWidget extends WidgetType {
	constructor(
		readonly source: string,
		readonly isInline: boolean,
		readonly renderedBlocks: RenderedBlocks,
		readonly openReference: (key: string) => void = () => {},
	) {
		super();
	}

	eq(other: RenderedWidget) {
		return other.source === this.source && other.isInline === this.isInline;
	}

	toDOM(view: EditorView) {
		const element = document.createElement(this.isInline ? "span" : "div");

		this.renderedBlocks.add({
			element,
			source: this.source,
			isInline: this.isInline,
			edit: (target) => {
				const { state } = view;
				const position = view.posAtDOM(element);

				const footnote = target.closest(`[id^="${FOOTNOTE_ID}"]`);
				const label = footnote?.id.slice(FOOTNOTE_ID.length);
				const definition = footnotesOf(state).definitions.find(
					(known) => known.label === label,
				);
				const reference = target.closest("[id^=reference-]");
				if (reference) {
					const number = Number(reference.id.slice("reference-".length));
					this.openReference(citedKeys(state)[number - 1]);
					return;
				}

				if (definition) {
					view.dispatch({
						selection: { anchor: definition.to },
						scrollIntoView: true,
					});
					view.focus();
					return;
				}

				const fenced = closestNode(state, position, 1, TEXT_BLOCKS);
				const lastTextLine = fenced
					? state.doc.lineAt(fenced.to).number - 1
					: state.doc.lineAt(position).number;
				const line = state.doc.line(lastTextLine);
				const isCaption = target.closest("figcaption") !== null;
				const blockEnd = isCaption
					? line.from + line.text.lastIndexOf('"')
					: line.to;
				const anchor = this.isInline ? position : blockEnd;

				view.dispatch({ selection: { anchor } });
				view.focus();
			},
		});

		return element;
	}

	updateDOM(element: HTMLElement, _: EditorView, from: this) {
		if (from.isInline !== this.isInline) return false;

		this.renderedBlocks.updateSource(element, this.source);
		return true;
	}

	destroy(element: HTMLElement) {
		this.renderedBlocks.remove(element);
	}
}

class SpacerWidget extends WidgetType {
	constructor(readonly height: number) {
		super();
	}

	eq(other: SpacerWidget) {
		return other.height === this.height;
	}

	toDOM() {
		const spacer = document.createElement("div");
		spacer.style.height = `${this.height}px`;

		return spacer;
	}
}

class MarkWidget extends WidgetType {
	constructor(readonly mark: string) {
		super();
	}

	eq(other: MarkWidget) {
		return other.mark === this.mark;
	}

	toDOM() {
		const template = document.createElement("template");
		template.innerHTML = this.mark;

		return template.content.firstElementChild as HTMLElement;
	}
}

class ListMarkerWidget extends WidgetType {
	constructor(readonly number: string | undefined) {
		super();
	}

	eq(other: ListMarkerWidget) {
		return other.number === this.number;
	}

	toDOM() {
		const marker = document.createElement("span");
		marker.className = this.number ? "cm-list-number" : "cm-list-bullet";
		marker.textContent = this.number ?? "";

		return marker;
	}
}

class CheckboxWidget extends WidgetType {
	constructor(readonly isChecked: boolean) {
		super();
	}

	eq(other: CheckboxWidget) {
		return other.isChecked === this.isChecked;
	}

	toDOM(view: EditorView) {
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.checked = this.isChecked;

		checkbox.addEventListener("mousedown", (event) => event.preventDefault());
		checkbox.addEventListener("change", () => {
			const line = view.state.doc.lineAt(view.posAtDOM(checkbox));
			const from = line.from + line.text.indexOf("[") + 1;
			const insert = this.isChecked ? " " : "x";
			view.dispatch({ changes: { from, to: from + 1, insert } });
		});

		const item = document.createElement("li");
		item.className = "cm-list-checkbox";
		item.append(checkbox);

		return item;
	}
}

const hidden = Decoration.replace({});
const inlineSource = Decoration.mark({ class: "cm-inline-source" });
const hiddenBlock = Decoration.replace({ block: true });

const startEditing = StateEffect.define();

const isEditing = StateField.define<boolean>({
	create: () => false,
	update: (value, transaction) =>
		value ||
		transaction.isUserEvent("input") ||
		transaction.effects.some((effect) => effect.is(startEditing)),
});

export const formulaTooltip = (renderedBlocks: RenderedBlocks) =>
	hoverTooltip(({ state }, position) => {
		const node = closestNode(state, position, 1, FORMULAS);
		if (!node) return null;

		const source = state.sliceDoc(node.from, node.to);

		return {
			pos: node.from,
			end: node.to,
			above: true,
			create() {
				const dom = document.createElement("div");
				dom.className = "cm-formula";
				renderedBlocks.add({
					element: dom,
					source,
					isInline: true,
					edit: () => {},
				});

				return { dom, destroy: () => renderedBlocks.remove(dom) };
			},
		};
	});

const setPointerDown = StateEffect.define<boolean>();

const isPointerDown = StateField.define<boolean>({
	create: () => false,
	update: (value, { effects }) =>
		effects.find((effect) => effect.is(setPointerDown))?.value ?? value,
});

const pointerTracker = ViewPlugin.define((view) => {
	const release = () => {
		if (!view.state.field(isPointerDown)) return;

		view.dispatch({ effects: setPointerDown.of(false) });
	};
	window.addEventListener("mouseup", release);
	window.addEventListener("dragend", release);

	return {
		destroy() {
			window.removeEventListener("mouseup", release);
			window.removeEventListener("dragend", release);
		},
	};
});

export const editingState: Extension = [
	blockGaps,
	isEditing,
	isPointerDown,
	pointerTracker,
	EditorView.domEventObservers({
		mousedown: (_, view) => view.dispatch({ effects: setPointerDown.of(true) }),
	}),
	EditorView.focusChangeEffect.of((_, focusing) =>
		focusing ? startEditing.of(null) : null,
	),
];

function createPreview(
	state: EditorState,
	renderedBlocks: RenderedBlocks,
	openReference: (key: string) => void,
): Preview {
	const { doc, selection } = state;
	const tree = ensureSyntaxTree(state, doc.length, PARSE_MS);

	const decorations: Range<Decoration>[] = [];
	const markers: Range<Decoration>[] = [];
	const hiddenBlocks: TextRange[] = [];
	const openBlocks: TextRange[] = [];
	const blocks: Block[] = [];
	const cited = citedKeys(state);
	const footnotes = footnotesOf(state);
	const moduleCode = moduleCodeOf(state);

	const isTouched = ({ from, to }: TextRange) =>
		state.field(isEditing) &&
		selection.ranges.some((range) => range.from <= to && range.to >= from);

	const tags = tagRanges(state);
	const openTags = tags.filter(isTouched);

	const isActive = (range: TextRange) =>
		isTouched(range) ||
		openTags.some((tag) => tag.from <= range.from && tag.to >= range.to);

	const hide = (from: number, to: number) => {
		if (from < to) decorations.push(hidden.range(from, to));
	};

	const addLineClass = ({ from, to }: TextRange, name: string) => {
		const last = doc.lineAt(to).number;

		for (let line = doc.lineAt(from).number; line <= last; line++) {
			const lineClass = Decoration.line({ class: name });
			decorations.push(lineClass.range(doc.line(line).from));
		}
	};

	const addRendered = (range: TextRange, name: string) => {
		const first = doc.lineAt(range.from);
		const last = doc.lineAt(range.to);
		const indent = doc.sliceString(first.from, range.from);
		if (indent.trim() !== "") return;

		const lines = doc.sliceString(first.from, last.to).split("\n");
		const text = lines
			.map((line) =>
				line.startsWith(indent) ? line.slice(indent.length) : line,
			)
			.join("\n");
		const source = TEXT_BLOCKS.includes(name)
			? text
			: withModuleCode(withNumbers(text, cited), moduleCode);

		const block = { from: first.from, to: last.to };
		if (indent === "") blocks.push({ ...block, style: source });
		const widget = new RenderedWidget(source, false, renderedBlocks);

		if (!isActive(block)) {
			const rendered = Decoration.replace({ widget, block: true });
			decorations.push(rendered.range(block.from, block.to));
			hiddenBlocks.push(block);
			return;
		}

		openBlocks.push(block);
		addLineClass(block, "cm-source");
		if (BLOCKS_WITH_LIVE_RESULT.includes(name)) {
			const result = Decoration.widget({ widget, block: true, side: 1 });
			decorations.push(result.range(block.to));
		}
	};

	for (const range of tags) {
		if (range.isBlock) addRendered(range, "Component");
	}
	const components = tags.filter((tag) => tag.isBlock || !isActive(tag));

	const unfinishedTag =
		openTags.length === 0 ? openTagAt(state, selection.main.head) : null;
	for (const { from, to } of unfinishedTag ? [unfinishedTag] : openTags) {
		decorations.push(inlineSource.range(from, to));
	}

	tree?.iterate({
		enter(cursor) {
			const { name, from, to, node } = cursor;

			const isInComponent = components.some(
				(range) => from >= range.from && to <= range.to,
			);
			if (isInComponent) return false;

			if (RENDERED_BLOCKS.includes(name)) {
				addRendered(node, name);
				return false;
			}

			if (name === "ModuleCode") {
				blocks.push({ from, to, style: "Paragraph" });
				addLineClass(node, "cm-module-code");
				if (foldAt(state, from)) decorations.push(foldToggle(state, from));
				return false;
			}

			const { firstChild } = node;
			const isLoneImage =
				name === "Paragraph" &&
				firstChild?.name === "Image" &&
				firstChild.from === from &&
				firstChild.to === to;
			if (isLoneImage) {
				addRendered(node, "Image");
				return false;
			}

			const isTopLevel = node.parent?.name === "Document";
			if (isTopLevel) {
				const heading = name.match(HEADING_PATTERN);
				const isFootnote = name === "FootnoteDefinition";
				const textStyle = isFootnote ? "Paragraph" : name;
				const style = heading ? `ATXHeading${heading[1]}` : textStyle;
				blocks.push({ from, to, style });
			}

			if (INLINE_SOURCES.includes(name)) {
				decorations.push(inlineSource.range(from, to));
			}
			if (name === "Expression" || name === "OpenTag") return false;

			if (name === "InlineMath" || name === "Image") {
				if (isActive(node)) return false;

				const source = doc.sliceString(from, to);
				const widget = new RenderedWidget(source, true, renderedBlocks);
				decorations.push(Decoration.replace({ widget }).range(from, to));
				return false;
			}

			if (name === "FootnoteDefinition") {
				const { label } = footnotes.definitions.find(
					(known) => known.from === from,
				) ?? { label: "" };
				const isListed = footnotes.labels.includes(label);
				if (isListed && !isActive(node)) {
					blocks.pop();
					hiddenBlocks.push({ from, to });
					decorations.push(hiddenBlock.range(from, to));
					return false;
				}
			}

			if (name === "FootnoteReference" && !isActive(node)) {
				const mark = footnoteMark(footnotes, doc.sliceString(from, to));
				if (mark) {
					const widget = new MarkWidget(mark);
					decorations.push(Decoration.replace({ widget }).range(from, to));
				}
				return false;
			}

			if (name === "Citation") {
				const textFrom = node.parent?.from ?? from;
				const wordEnd =
					textFrom + doc.sliceString(textFrom, from).search(/ *$/);
				if (isActive({ from: wordEnd, to })) return;

				const mark = withNumbers(doc.sliceString(from, to), cited);
				const widget = new MarkWidget(mark);
				decorations.push(Decoration.replace({ widget }).range(wordEnd, to));
			}

			const level = name.match(HEADING_PATTERN)?.[1];
			if (level) {
				const size = Object.entries(HEADING_SIZES).find(
					([heading]) => heading === `h${level}`,
				);
				const font = "jump-target font-heading font-bold text-balance";
				addLineClass(node, `${size?.[1] ?? ""} ${font}`);

				const number = doc.sliceString(from, to).match(NUMBER_PATTERN);
				if (number && !isActive(doc.lineAt(from))) {
					const start = from + number[1].length;
					const gutter = Decoration.mark({
						class: "lg:absolute lg:right-full lg:pr-3",
					});
					decorations.push(gutter.range(start, start + number[2].length));
				}
			}

			if (name === "Blockquote") {
				addLineClass(node, "cm-quote");
				addLineClass({ from, to: from }, "cm-quote-first");
				addLineClass({ from: to, to }, "cm-quote-last");
			}

			if (name === "InlineCode") {
				decorations.push(Decoration.mark({ tagName: "code" }).range(from, to));
			}

			if (name === "HeaderMark" || name === "QuoteMark") {
				const line = doc.lineAt(from);
				const space = doc.sliceString(to, to + 1) === " " ? 1 : 0;
				if (!isActive(line)) hide(from, Math.min(to + space, line.to));
			}

			const { parent } = node;
			if (HIDDEN_MARKS.includes(name) && parent && !isActive(parent)) {
				hide(from, to);
			}

			if (name === "Escape" && !isActive(node)) hide(from, from + 1);

			const linkClass = isActive(node) ? "cm-link" : "cm-link cm-link-rendered";
			const link = Decoration.mark({ class: linkClass });

			if (name === "Link" && node.getChild("URL")) {
				const [open, close] = node.getChildren("LinkMark");
				const hasText = open.to < close.from;
				if (hasText) decorations.push(link.range(open.to, close.from));

				if (hasText && !isActive(node)) {
					hide(open.from, open.to);
					hide(close.from, to);
				}
			}

			const isBareUrl = name === "URL" && parent?.name === "Paragraph";
			if (isBareUrl) decorations.push(link.range(from, to));

			if (name === "ListMark") {
				const line = doc.lineAt(from);
				const isBlockStart = doc.sliceString(line.from, from).trim() === "";
				const hasSpace = doc.sliceString(to, to + 1) === " ";
				if (!isBlockStart || !hasSpace) return;

				let depth = 0;
				for (let item = parent; item; item = item.parent) {
					if (item.name === "ListItem") depth++;
				}

				const task = parent?.getChild("Task")?.getChild("TaskMarker");
				const isDone = task && doc.sliceString(task.from, task.to) !== "[ ]";

				const itemLine = Decoration.line({
					class: isDone ? "cm-list-item cm-task-done" : "cm-list-item",
					attributes: { style: `padding-left: ${depth * LIST_INDENT_REM}rem` },
				});
				decorations.push(itemLine.range(line.from));

				const isOrdered = parent?.parent?.name === "OrderedList";
				const number = isOrdered ? doc.sliceString(from, to) : undefined;
				const widget = task
					? new CheckboxWidget(Boolean(isDone))
					: new ListMarkerWidget(number);
				const end = (task?.to ?? to) + 1;
				markers.push(Decoration.replace({ widget }).range(line.from, end));
			}
		},
	});

	const ownBlocks = [...hiddenBlocks, ...openBlocks];
	for (const { from, to } of components) {
		const isInBlock = ownBlocks.some(
			(block) => block.from <= from && block.to >= to,
		);
		if (isInBlock) continue;

		const source = withNumbers(doc.sliceString(from, to), cited);
		const widget = new RenderedWidget(
			withModuleCode(source, moduleCode),
			true,
			renderedBlocks,
		);
		decorations.push(Decoration.replace({ widget }).range(from, to));
	}

	blocks.sort((a, b) => a.from - b.from);
	const paragraph = { from: doc.length, to: doc.length, style: "Paragraph" };
	const paragraphGap = gapBetween(state, paragraph, paragraph);

	const addGapLine = (number: number, height: number) => {
		const style = `height: ${height}px; line-height: ${height}px`;
		const gapLine = Decoration.line({ attributes: { style } });
		decorations.push(gapLine.range(doc.line(number).from));
	};

	const isHiddenLine = (number: number) => {
		const { from, to } = doc.line(number);

		return hiddenBlocks.some((block) => block.from <= from && block.to >= to);
	};

	for (const [index, above] of blocks.entries()) {
		const isList = LIST_PATTERN.test(above.style);
		const isLast = index === blocks.length - 1;
		const below = isLast ? paragraph : blocks[index + 1];

		if (isList && paragraphGap !== undefined) {
			const last = doc.lineAt(above.to).number;
			for (let line = doc.lineAt(above.from).number; line < last; line++) {
				const isGap = doc.line(line).text.trim() === "";
				if (!isGap || isActive(doc.line(line))) continue;

				const startsItem = LIST_ITEM_PATTERN.test(doc.line(line + 1).text);
				addGapLine(line, startsItem ? 0 : paragraphGap);
			}
		}

		const gap = gapBetween(state, above, below);
		if (gap === undefined) continue;

		const listEdges = [above, below].filter(({ style }) =>
			LIST_PATTERN.test(style),
		);
		const height = Math.max(0, gap - listEdges.length * LIST_ITEM_PADDING_PX);

		const lastLine = doc.lineAt(above.to).number;
		const nextLine = isLast ? doc.lines + 1 : doc.lineAt(below.from).number;
		const between = Array.from(
			{ length: nextLine - lastLine - 1 },
			(_, offset) => lastLine + 1 + offset,
		);
		const firstHidden = between.findIndex(isHiddenLine);
		for (const [offset, line] of between.entries()) {
			if (isHiddenLine(line)) continue;

			const isBesideFootnote =
				firstHidden >= 0 && (isLast || offset > firstHidden);
			if (isBesideFootnote) {
				if (!isActive(doc.line(line))) addGapLine(line, 0);
			} else if (offset % 2 === 0) addGapLine(line, height);
		}

		const isTight = !isLast && nextLine === lastLine + 1;
		if (isTight) {
			const spacer = new SpacerWidget(height);
			decorations.push(
				Decoration.widget({ widget: spacer, block: true, side: -1 }).range(
					below.from,
				),
			);
		}
	}

	const marks = footnotes.labels.map((label) => `[^${label}]`).join(" ");
	const definitions = footnotes.definitions
		.filter(({ label }) => footnotes.labels.includes(label))
		.map(({ from, to }) => withNumbers(doc.sliceString(from, to), cited));
	const endParts = [
		marks && `<div hidden>\n\n${marks}\n\n</div>`,
		...definitions,
		cited.length > 0 && `\\nocite{${cited.join(",")}}`,
	].filter(Boolean);

	if (endParts.length > 0) {
		const source = endParts.join("\n\n");
		const list = { from: doc.length, to: doc.length, style: source };
		const spacer = new SpacerWidget(
			gapBetween(state, blocks.at(-1) ?? paragraph, list) ?? 0,
		);
		const widget = new RenderedWidget(
			source,
			false,
			renderedBlocks,
			openReference,
		);
		decorations.push(
			Decoration.widget({ widget: spacer, block: true, side: 2 }).range(
				doc.length,
			),
			Decoration.widget({ widget, block: true, side: 3 }).range(doc.length),
		);
		blocks.push(list);
	}

	return {
		blocks,
		decorations: Decoration.set(decorations, true),
		markers: Decoration.set(markers, true),
		hiddenBlocks,
	};
}

export function livePreview(
	renderedBlocks: RenderedBlocks,
	openReference: (key: string) => void,
): Extension {
	const preview = StateField.define<Preview>({
		create: (state) => createPreview(state, renderedBlocks, openReference),
		update(value, transaction) {
			const { startState, state, docChanged, selection } = transaction;

			const isFirstEdit =
				startState.field(isEditing) !== state.field(isEditing);
			const hasNewTree = syntaxTree(startState) !== syntaxTree(state);
			const isDragging = state.field(isPointerDown) && !docChanged;
			if (isDragging) return value;

			const hasNewFolds = foldedRanges(startState) !== foldedRanges(state);
			const hasNewGaps = startState.field(blockGaps) !== state.field(blockGaps);
			const isReleased = startState.field(isPointerDown);
			const isStale =
				docChanged ||
				selection ||
				isFirstEdit ||
				hasNewTree ||
				isReleased ||
				hasNewFolds ||
				hasNewGaps;

			return isStale
				? createPreview(state, renderedBlocks, openReference)
				: value;
		},
		provide: (field) => [
			EditorView.decorations.from(field, ({ decorations }) => decorations),
			EditorView.decorations.from(field, ({ markers }) => markers),
			EditorView.atomicRanges.of((view) => view.state.field(field).markers),
		],
	});

	const skipListMarker = EditorState.transactionFilter.of((transaction) => {
		const { startState, selection, docChanged } = transaction;
		if (docChanged || !selection?.main.empty) return transaction;

		const { head } = selection.main;
		const start = startState.selection.main.head;
		let anchor = head;

		const { markers } = startState.field(preview);
		markers.between(head, head, (from, to) => {
			if (head !== from) return;

			const leavesLine = start === to && from > 0;
			anchor = leavesLine ? from - 1 : to;
		});

		return anchor === head
			? transaction
			: [transaction, { selection: { anchor } }];
	});

	const moveByLine =
		(direction: 1 | -1, isExtending: boolean): Command =>
		(view) => {
			const { doc, selection } = view.state;
			const { anchor, head, empty } = selection.main;
			if (!empty && !isExtending) return false;

			const line = doc.lineAt(head);
			const next = view.moveVertically(selection.main, direction === 1);
			const nextLine = line.number + direction;
			const reached = doc.lineAt(next.head).number;
			const staysInLine = next.head !== head && reached === line.number;
			const isAtEdge = nextLine < 1 || nextLine > doc.lines;
			if (staysInLine || isAtEdge) return false;

			const { from, to } = doc.line(nextLine);
			const block = view.state
				.field(preview)
				.hiddenBlocks.find((hidden) => hidden.from <= from && hidden.to >= to);
			if (!block && reached === nextLine) return false;

			const column = Math.min(from + head - line.from, to);
			const nearEdge = direction === 1 ? block?.from : block?.to;
			const farEdge = direction === 1 ? block?.to : block?.from;
			const target = (isExtending ? farEdge : nearEdge) ?? column;
			view.dispatch({
				selection: { anchor: isExtending ? anchor : target, head: target },
				scrollIntoView: true,
			});
			return true;
		};

	return [
		measureGaps((state) => state.field(preview).blocks, renderedBlocks),
		preview,
		skipListMarker,
		keymap.of([
			{
				key: "ArrowDown",
				run: moveByLine(1, false),
				shift: moveByLine(1, true),
			},
			{
				key: "ArrowUp",
				run: moveByLine(-1, false),
				shift: moveByLine(-1, true),
			},
		]),
	];
}
