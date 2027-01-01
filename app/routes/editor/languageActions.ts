import {
	type Completion,
	type CompletionSource,
	startCompletion,
} from "@codemirror/autocomplete";
import {
	formatDocument,
	jumpToDefinition,
	jumpToDefinitionKeymap,
	LSPPlugin,
	renameKeymap,
} from "@codemirror/lsp-client";
import { type ChangeSpec, StateEffect, StateField } from "@codemirror/state";
import {
	type Command,
	Decoration,
	EditorView,
	keymap,
	WidgetType,
} from "@codemirror/view";
import { asyncDecorations } from "./asyncDecorations";
import { colorSquare } from "./languageCompletions";

const COLOR_DELAY_MS = 400;
const SAVE_ACTIONS = ["source.fixAll.biome", "source.organizeImports.biome"];

interface Position {
	line: number;
	character: number;
}

interface Range {
	start: Position;
	end: Position;
}

interface CodeAction {
	title: string;
	edit: { changes?: Record<string, { range: Range; newText: string }[]> };
}

interface ColorInformation {
	range: Range;
	color: { red: number; green: number; blue: number; alpha: number };
}

async function fetchActions(
	plugin: LSPPlugin,
	from: number,
	to: number,
	only?: string[],
) {
	plugin.client.sync();
	const { doc } = plugin.view.state;
	const actions = await plugin.client.request<object, CodeAction[] | null>(
		"textDocument/codeAction",
		{
			textDocument: { uri: plugin.uri },
			range: { start: plugin.toPosition(from), end: plugin.toPosition(to) },
			context: { diagnostics: [], only },
		},
	);
	if (doc !== plugin.view.state.doc) return [];

	return (actions ?? []).flatMap(({ title, edit }) => {
		const edits = edit.changes?.[plugin.uri] ?? [];
		const isInText = edits.every(({ range }) => range.end.line < doc.lines);
		const changes = edits.map(
			({ range, newText }): ChangeSpec => ({
				from: plugin.fromPosition(range.start),
				to: plugin.fromPosition(range.end),
				insert: newText,
			}),
		);

		return isInText && changes.length > 0 ? [{ title, changes }] : [];
	});
}

export const setFixes = StateEffect.define<Completion[]>();

export const fixes = StateField.define<Completion[]>({
	create: () => [],
	update(value, { docChanged, selection, effects }) {
		const found = effects.find((effect) => effect.is(setFixes));
		if (found) return found.value;

		return docChanged || selection ? [] : value;
	},
});

const completeFixes: CompletionSource = ({ state, pos }) => {
	const options = state.field(fixes);

	return options.length > 0 ? { from: pos, options, filter: false } : null;
};

export const withFixes = (sources: CompletionSource[]): CompletionSource[] => [
	completeFixes,
	...sources.map(
		(source): CompletionSource =>
			(context) =>
				context.state.field(fixes).length > 0 ? null : source(context),
	),
];

const showFixes: Command = (view) => {
	const plugin = LSPPlugin.get(view);
	if (!plugin) return false;

	const { from, to } = view.state.selection.main;
	fetchActions(plugin, from, to).then((actions) => {
		const options = actions.map(({ title, changes }, index) => ({
			label: title,
			boost: -index,
			apply: () => view.dispatch({ changes, userEvent: "input.fix" }),
		}));
		const none = { label: "nothing to fix here", apply: () => {} };

		view.dispatch({ effects: setFixes.of(options.length ? options : [none]) });
		startCompletion(view);
	});
	return true;
};

const fixAndFormat: Command = (view) => {
	const plugin = LSPPlugin.get(view);
	if (!plugin) return false;

	const run = async () => {
		for (const kind of SAVE_ACTIONS) {
			const { length } = view.state.doc;
			for (const { changes } of await fetchActions(plugin, 0, length, [kind])) {
				view.dispatch({ changes, userEvent: "input.fix" });
			}
		}
		formatDocument(view);
	};
	run();
	return true;
};

const jumpOnClick = EditorView.domEventHandlers({
	mousedown(event, view) {
		const isJump = event.button === 0 && (event.metaKey || event.ctrlKey);
		const position = view.posAtCoords(event);
		if (!isJump || position === null || !LSPPlugin.get(view)) return false;

		event.preventDefault();
		view.dispatch({ selection: { anchor: position } });
		return jumpToDefinition(view);
	},
});

class ColorWidget extends WidgetType {
	constructor(readonly color: string) {
		super();
	}

	eq(other: ColorWidget) {
		return other.color === this.color;
	}

	toDOM = () => colorSquare(this.color);
}

async function fetchColorSquares(view: EditorView) {
	const plugin = LSPPlugin.get(view);
	if (!plugin) return [];

	plugin.client.sync();
	const found = await plugin.client.request<object, ColorInformation[] | null>(
		"textDocument/documentColor",
		{ textDocument: { uri: plugin.uri } },
	);
	return (found ?? []).map(({ range, color }) => {
		const channels = [color.red, color.green, color.blue].map((part) =>
			Math.round(part * 255),
		);
		const widget = new ColorWidget(
			`rgb(${channels.join(" ")} / ${color.alpha})`,
		);

		return Decoration.widget({ widget }).range(
			plugin.fromPosition(range.start),
		);
	});
}

export const languageActions = [
	fixes,
	asyncDecorations(fetchColorSquares, COLOR_DELAY_MS),
	jumpOnClick,
	keymap.of([
		{ key: "Mod-.", run: showFixes },
		...renameKeymap,
		...jumpToDefinitionKeymap,
	]),
];

export const formatKeymap = [
	{ key: "Mod-s", run: fixAndFormat, preventDefault: true },
];
