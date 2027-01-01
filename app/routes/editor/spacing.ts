import {
	type EditorState,
	type Extension,
	StateEffect,
	StateField,
} from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";
import type { RenderedBlocks } from "./renderedBlocks";

const SPECIMENS: Record<string, string> = {
	Paragraph: "text",
	ATXHeading1: "# text",
	ATXHeading2: "## text",
	ATXHeading3: "### text",
	ATXHeading4: "#### text",
	ATXHeading5: "##### text",
	ATXHeading6: "###### text",
	BulletList: "- text",
	OrderedList: "1. text",
	Blockquote: "> text",
};

const SPECIMEN_SOURCE = Object.values(SPECIMENS).join("\n\n");

export interface Block {
	from: number;
	to: number;
	style: string;
}

interface BlockGaps {
	width: number;
	heights: Map<string, number>;
}

const gapKey = (above: Block, below: Block) => `${above.style}\0${below.style}`;

export const shownElements = (parent: Element) =>
	[...parent.children].filter((element) => element.getClientRects().length > 0);

const setGaps = StateEffect.define<BlockGaps>();

export const blockGaps = StateField.define<BlockGaps>({
	create: () => ({ width: 0, heights: new Map() }),
	update: (value, { effects }) =>
		effects.find((effect) => effect.is(setGaps))?.value ?? value,
});

export const gapBetween = (state: EditorState, above: Block, below: Block) =>
	state.field(blockGaps).heights.get(gapKey(above, below));

class GapMeasurer {
	readonly #samples = document.createElement("div");
	readonly #specimens = document.createElement("div");
	readonly #stage = document.createElement("div");
	readonly #observer: MutationObserver;
	readonly #request = {
		key: "block-gaps",
		read: () => this.#measureMissing(),
		write: (gaps: BlockGaps | null) => {
			if (gaps) queueMicrotask(() => this.#save(gaps));
		},
	};

	constructor(
		readonly view: EditorView,
		readonly getBlocks: (state: EditorState) => Block[],
		readonly renderedBlocks: RenderedBlocks,
	) {
		this.#samples.className = "cm-samples";
		this.#samples.ariaHidden = "true";
		this.#specimens.className = "cm-specimens";
		this.#samples.append(this.#stage, this.#specimens);
		view.dom.append(this.#samples);

		renderedBlocks.add({
			element: this.#specimens,
			source: SPECIMEN_SOURCE,
			isInline: false,
			edit: () => {},
		});
		this.#observer = new MutationObserver(() => this.update());
		this.#observer.observe(this.#specimens, { childList: true, subtree: true });
	}

	update() {
		this.view.requestMeasure(this.#request);
	}

	destroy() {
		this.#observer.disconnect();
		this.renderedBlocks.remove(this.#specimens);
		this.#samples.remove();
	}

	#save(gaps: BlockGaps) {
		if (!this.#samples.isConnected) return;

		this.view.dispatch({ effects: setGaps.of(gaps) });
	}

	#elementsOf({ style }: Block) {
		const index = Object.keys(SPECIMENS).indexOf(style);
		const specimens = this.#specimens.querySelector(".cm-rendered");
		if (index >= 0)
			return specimens ? shownElements(specimens).slice(index, index + 1) : [];

		const rendered = this.renderedBlocks
			.getAll()
			.find(({ source, isInline }) => source === style && !isInline);
		const content = rendered?.element.querySelector(".cm-rendered");
		return content ? shownElements(content) : [];
	}

	#measureGap(above: Block, below: Block) {
		const upper = this.#elementsOf(above);
		const lower = this.#elementsOf(below);
		if (upper.length === 0 || lower.length === 0) return null;

		const copies = [...upper, ...lower].map((element) =>
			element.cloneNode(true),
		);
		this.#stage.replaceChildren(...copies);
		const { children } = this.#stage;
		const { bottom } = children[upper.length - 1].getBoundingClientRect();
		const { top } = children[upper.length].getBoundingClientRect();
		this.#stage.replaceChildren();

		return top - bottom;
	}

	#measureMissing(): BlockGaps | null {
		const saved = this.view.state.field(blockGaps);
		const width = this.#stage.clientWidth;
		const heights = new Map(width === saved.width ? saved.heights : []);
		const knownCount = heights.size;

		const paragraph = { from: 0, to: 0, style: "Paragraph" };
		const blocks = [paragraph, paragraph, ...this.getBlocks(this.view.state)];
		for (const [index, below] of blocks.entries()) {
			const above = blocks[index - 1];
			if (!above || heights.has(gapKey(above, below))) continue;

			const gap = this.#measureGap(above, below);
			if (gap !== null) heights.set(gapKey(above, below), gap);
		}

		return heights.size === knownCount ? null : { width, heights };
	}
}

export const measureGaps = (
	getBlocks: (state: EditorState) => Block[],
	renderedBlocks: RenderedBlocks,
): Extension => [
	EditorView.editorAttributes.compute(
		[blockGaps],
		(state): Record<string, string> => {
			const isMeasured = state.field(blockGaps).width > 0;

			return isMeasured ? {} : { class: "cm-unmeasured" };
		},
	),
	ViewPlugin.define((view) => new GapMeasurer(view, getBlocks, renderedBlocks)),
];
