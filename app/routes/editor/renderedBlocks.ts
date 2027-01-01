export interface RenderedBlock {
	id: number;
	element: HTMLElement;
	source: string;
	isInline: boolean;
	edit: (target: Element) => void;
}

export class RenderedBlocks {
	#blocks: RenderedBlock[] = [];
	#listeners = new Set<() => void>();
	#nextId = 0;

	getAll = () => this.#blocks;

	subscribe = (listener: () => void) => {
		this.#listeners.add(listener);

		return () => this.#listeners.delete(listener);
	};

	add(block: Omit<RenderedBlock, "id">) {
		this.#replaceAll([...this.#blocks, { ...block, id: this.#nextId++ }]);
	}

	updateSource(element: HTMLElement, source: string) {
		this.#replaceAll(
			this.#blocks.map((block) =>
				block.element === element ? { ...block, source } : block,
			),
		);
	}

	remove(element: HTMLElement) {
		this.#replaceAll(this.#blocks.filter((block) => block.element !== element));
	}

	#replaceAll(blocks: RenderedBlock[]) {
		this.#blocks = blocks;
		for (const listener of this.#listeners) listener();
	}
}
