import {
	closeCompletion,
	completionStatus,
	moveCompletionSelection,
} from "@codemirror/autocomplete";
import { insertNewlineAndIndent } from "@codemirror/commands";
import {
	foldAll,
	foldCode,
	toggleFold,
	unfoldAll,
	unfoldCode,
} from "@codemirror/language";
import { nextDiagnostic, previousDiagnostic } from "@codemirror/lint";
import {
	jumpToDefinition,
	renameSymbol,
	showSignatureHelp,
} from "@codemirror/lsp-client";
import {
	EditorSelection,
	EditorState,
	type Extension,
	Facet,
	Prec,
} from "@codemirror/state";
import {
	type Command,
	drawSelection,
	EditorView,
	keymap,
	runScopeHandlers,
	ViewPlugin,
} from "@codemirror/view";
import { CodeMirror, getCM, Vim, vim } from "@replit/codemirror-vim";
import { BAR_HEIGHT_PX } from "./editorTheme";
import { fixAndFormat, showFixes, showHover } from "./languageActions";
import {
	isSurroundTyped,
	type Surrounding,
	surroundingAt,
	surroundPair,
} from "./surround";
import "./vimObjects";

const KEYS_SETTING = "editor-keys";
const MAPPING = "mapping";
const NAMED_KEYS: Record<string, string> = {
	"<CR>": "\n",
	"<Space>": " ",
	"<lt>": "<",
};
const WORD_MOTIONS = ["w", "W", "e", "E"];
const CHARACTER_SEARCHES = ["f", "F", "t", "T"];

type VimEditor = NonNullable<ReturnType<typeof getCM>>;
type VimState = NonNullable<VimEditor["state"]["vim"]>;
type Position = ReturnType<VimEditor["posFromIndex"]>;

interface Waiting {
	keys: string;
	isComplete: (keys: string) => boolean;
	run: (keys: string) => void;
}

interface Sneak {
	pair: string;
	isForward: boolean;
}

interface VimSettings {
	movesByShownLine?: boolean;
	newline?: Command;
	save?: Command;
	quit?: () => void;
}

const settings = Facet.define<VimSettings, VimSettings>({
	combine: ([own = {}]) => own,
});

const waiting = new WeakMap<EditorView, Waiting>();
const sneaks = new WeakMap<EditorView, Sneak>();

const viewOf = (editor: VimEditor) => editor.cm6;

const waitForKeys = (
	view: EditorView,
	isComplete: Waiting["isComplete"],
	run: Waiting["run"],
) => waiting.set(view, { keys: "", isComplete, run });

const { handleKey } = Vim;

const press = (editor: VimEditor, key: string) =>
	handleKey.call(Vim, editor, key, MAPPING);

const visibleHeight = ({ scrollDOM }: EditorView) =>
	Math.min(scrollDOM.clientHeight, window.innerHeight - BAR_HEIGHT_PX);

function mapCommand(keys: string, command: Command) {
	Vim.defineAction(keys, (editor: VimEditor) => command(viewOf(editor)));
	Vim.mapCommand(keys, "action", keys, {}, { context: "normal" });
}

Vim.setOption("pcre", false);
Vim.unmap("<Space>", undefined as unknown as string);
mapCommand("gd", jumpToDefinition);
mapCommand("K", showHover);
mapCommand("gK", showSignatureHelp);
mapCommand("]d", nextDiagnostic);
mapCommand("[d", previousDiagnostic);
mapCommand("<Space>ca", showFixes);
mapCommand("<Space>cr", renameSymbol);
mapCommand("<Space>cf", fixAndFormat);
mapCommand("<Space>co", fixAndFormat);
mapCommand("<Space>cd", showHover);
mapCommand("za", toggleFold);
mapCommand("zo", unfoldCode);
mapCommand("zc", foldCode);
mapCommand("zR", unfoldAll);
mapCommand("zM", foldAll);

const save: Command = (view) =>
	view.state.facet(settings).save?.(view) ?? false;
const quit = (editor: VimEditor) =>
	viewOf(editor).state.facet(settings).quit?.();

mapCommand("<C-s>", save);
Vim.defineEx("write", "w", (editor: VimEditor) => save(viewOf(editor)));
Vim.defineEx("quit", "q", quit);
for (const name of ["wq", "xit"]) {
	Vim.defineEx(name, name === "xit" ? "x" : name, (editor: VimEditor) => {
		save(viewOf(editor));
		quit(editor);
	});
}

CodeMirror.commands.newlineAndIndentContinueComment = (editor: VimEditor) => {
	const view = viewOf(editor);
	const { newline = insertNewlineAndIndent } = view.state.facet(settings);
	newline(view);
};

const SCREEN_PARTS = { H: 0, M: 0.5, L: 1 };
for (const [key, part] of Object.entries(SCREEN_PARTS)) {
	Vim.defineMotion(`screen${key}`, (editor: VimEditor) => {
		const view = viewOf(editor);
		const box = view.scrollDOM.getBoundingClientRect();
		const top = Math.max(box.top, BAR_HEIGHT_PX) + 1;
		const bottom = Math.min(box.bottom, window.innerHeight) - 1;
		const left = view.contentDOM.getBoundingClientRect().left;
		const y = top + (bottom - top) * part;

		return editor.posFromIndex(view.posAtCoords({ x: left, y }, false));
	});
	const motionArgs = { linewise: true, toJumplist: true };
	Vim.mapCommand(key, "motion", `screen${key}`, motionArgs, {});
}

const SCREEN_MOVES = { "<C-d>": 0.5, "<C-u>": -0.5, "<C-f>": 1, "<C-b>": -1 };
for (const [keys, screens] of Object.entries(SCREEN_MOVES)) {
	const name = `screens${screens}`;
	Vim.defineMotion(name, (editor: VimEditor, head, { repeat = 1 }) => {
		const view = viewOf(editor);
		const distance = visibleHeight(view) * Math.abs(screens) * repeat;
		const start = EditorSelection.cursor(editor.indexFromPos(head));
		const moved = view.moveVertically(start, screens > 0, distance);

		return editor.posFromIndex(moved.head);
	});
	for (const context of ["normal", "visual"]) {
		Vim.mapCommand(keys, "motion", name, {}, { context });
	}
}

const CURSOR_PLACES = {
	zz: "center",
	"z.": "center",
	zt: "start",
	"z<CR>": "start",
	zb: "end",
	"z-": "end",
} as const;
for (const [keys, y] of Object.entries(CURSOR_PLACES)) {
	mapCommand(keys, (view) => {
		const { head } = view.state.selection.main;
		const margins = { y, yMargin: 0 };
		view.dispatch({ effects: EditorView.scrollIntoView(head, margins) });
		return true;
	});
}

const scrollByLines =
	(lines: number): Command =>
	(view) => {
		const { scrollDOM, defaultLineHeight } = view;
		const hasOwnScroll = scrollDOM.scrollHeight > scrollDOM.clientHeight + 1;
		const scroller = hasOwnScroll ? scrollDOM : window;
		scroller.scrollBy(0, lines * defaultLineHeight);
		return true;
	};
mapCommand("<C-e>", scrollByLines(1));
mapCommand("<C-y>", scrollByLines(-1));

Vim.defineMotion("sneak", (editor: VimEditor, head: Position) => {
	const view = viewOf(editor);
	const sneak = sneaks.get(view);
	if (!sneak) return null;

	const text = view.state.doc.toString();
	const from = editor.indexFromPos(head);
	const found = sneak.isForward
		? text.indexOf(sneak.pair, from + 1)
		: text.lastIndexOf(sneak.pair, from - 1);
	const isFound = found >= 0 && (sneak.isForward || from > 0);

	return isFound ? editor.posFromIndex(found) : null;
});
Vim.mapCommand("<Sneak>", "motion", "sneak", {}, {});

const startSneak = (view: EditorView, editor: VimEditor, isForward: boolean) =>
	waitForKeys(
		view,
		(keys) => keys.length === 2,
		(pair) => {
			sneaks.set(view, { pair, isForward });
			press(editor, "<Sneak>");
		},
	);

function surround(view: EditorView, from: number, to: number) {
	waitForKeys(view, isSurroundTyped, (keys) => {
		const [open, close] = surroundPair(keys);
		view.dispatch({
			changes: [
				{ from, insert: open },
				{ from: to, insert: close },
			],
			selection: { anchor: from },
			userEvent: "input.surround",
		});
	});
}

function changeSurround(
	view: EditorView,
	{ open, close }: Surrounding,
	[before, after]: [string, string],
) {
	view.dispatch({
		changes: [
			{ ...open, insert: before },
			{ ...close, insert: after },
		],
		selection: { anchor: open.from },
		userEvent: "input.surround",
	});
}

const surroundingOf = ({ state }: EditorView, key: string) =>
	surroundingAt(state.doc.toString(), state.selection.main.head, key);

Vim.defineOperator(
	"surround",
	(
		editor: VimEditor,
		_args: object,
		[{ anchor, head }]: { anchor: Position; head: Position }[],
		start: Position,
	) => {
		const view = viewOf(editor);
		const [from, end] = [anchor, head]
			.map((position) => editor.indexFromPos(position))
			.sort((a, b) => a - b);
		const text = view.state.sliceDoc(from, end);
		surround(view, from, from + text.trimEnd().length);

		return start;
	},
);
Vim.mapCommand("<Surround>", "operator", "surround", {}, {});

function surroundLine(view: EditorView) {
	const line = view.state.doc.lineAt(view.state.selection.main.head);
	const indent = line.text.length - line.text.trimStart().length;
	surround(view, line.from + indent, line.from + line.text.trimEnd().length);
}

const registers = Vim.getRegisterController();
const unnamed = () => registers.getRegister('"');

const { pushText } = registers;
registers.pushText = (name, operator, text, linewise, blockwise) => {
	pushText.call(registers, name, operator, text, linewise, blockwise);
	if (name) return;

	navigator.clipboard.writeText(unnamed().toString()).catch(() => {});
};

let canReadClipboard = false;

async function readClipboard() {
	const copied = await navigator.clipboard.readText().catch(() => null);
	canReadClipboard = copied !== null;

	const isNewer = copied !== null && copied !== unnamed().toString();
	if (isNewer) unnamed().setText(copied, copied.endsWith("\n"), false);
}

async function readAllowedClipboard() {
	const name = "clipboard-read" as PermissionName;
	const permission = await navigator.permissions.query({ name });
	if (permission.state === "granted") await readClipboard();
}

const clipboardReader = ViewPlugin.define(() => {
	const read = () => {
		readAllowedClipboard().catch(() => {});
	};
	const readAfterCopy = () => setTimeout(read);
	read();
	window.addEventListener("focus", read);
	document.addEventListener("copy", readAfterCopy);
	document.addEventListener("cut", readAfterCopy);

	return {
		destroy() {
			window.removeEventListener("focus", read);
			document.removeEventListener("copy", readAfterCopy);
			document.removeEventListener("cut", readAfterCopy);
		},
	};
});

function startKeys(
	view: EditorView,
	editor: VimEditor,
	{ inputState, visualMode, visualLine }: VimState,
	key: string,
) {
	const { operator, keyBuffer, registerName, prefixRepeat } = inputState;
	if (keyBuffer.length > 0) return false;

	if (operator) {
		const isSneak = key === "z" || key === "Z";
		if (isSneak) startSneak(view, editor, key === "z");
		if (isSneak) return true;

		const { text } = view.state.doc.lineAt(view.state.selection.main.head);
		const isEmptyWord =
			operator === "change" && WORD_MOTIONS.includes(key) && text === "";
		if (isEmptyWord) {
			press(editor, "<Esc>");
			press(editor, "i");
			return true;
		}
		if (key !== "s") return false;

		press(editor, "<Esc>");
		switch (operator) {
			case "delete":
				waitForKeys(view, Boolean, (old) => {
					const found = surroundingOf(view, old);
					if (found) changeSurround(view, found, ["", ""]);
				});
				return true;
			case "change":
				waitForKeys(
					view,
					(keys) => keys.length > 1 && isSurroundTyped(keys.slice(1)),
					(keys) => {
						const found = surroundingOf(view, keys[0]);
						const pair = surroundPair(keys.slice(1));
						if (found) changeSurround(view, found, pair);
					},
				);
				return true;
			case "yank":
				press(editor, "<Surround>");
				return true;
			case "surround":
				surroundLine(view);
				return true;
			default:
				return false;
		}
	}

	const sneak = sneaks.get(view);
	if (CHARACTER_SEARCHES.includes(key)) sneaks.delete(view);

	switch (key) {
		case "s":
			startSneak(view, editor, true);
			return true;
		case "Z":
			if (visualMode) startSneak(view, editor, false);
			return visualMode;
		case "S": {
			if (!visualMode) {
				startSneak(view, editor, false);
				return true;
			}

			const { from, to } = view.state.selection.main;
			const text = view.state.sliceDoc(from, to);
			press(editor, "<Esc>");
			surround(view, from, from + text.trimEnd().length);
			return true;
		}
		case ";":
		case ",": {
			if (!sneak) return false;

			const isForward = key === ";" ? sneak.isForward : !sneak.isForward;
			sneaks.set(view, { ...sneak, isForward });
			press(editor, "<Sneak>");
			sneaks.set(view, sneak);
			return true;
		}
		case "p":
		case "P": {
			const register = registers.getRegister(registerName ?? '"');
			const paste = () => {
				press(editor, key);
				const { head } = view.state.selection.main;
				const isBeforeCursor = key === "P" && !visualMode && head > 0;
				if (isBeforeCursor && !register.linewise && !register.blockwise) {
					view.dispatch({ selection: { anchor: head - 1 } });
				}
			};
			if (registerName || canReadClipboard) paste();
			else readClipboard().then(paste);
			return true;
		}
		case "j":
		case "k": {
			const { movesByShownLine } = view.state.facet(settings);
			const isPlain = prefixRepeat.length === 0 && !visualLine;
			if (!movesByShownLine || !isPlain) return false;

			if (visualMode) {
				press(editor, "g");
				press(editor, key);
				return true;
			}

			const arrow = key === "j" ? "ArrowDown" : "ArrowUp";
			const before = view.state.selection.main.head;
			const event = new KeyboardEvent("keydown", { key: arrow });
			runScopeHandlers(view, event, "editor");

			const { head } = view.state.selection.main;
			const staysInRow =
				view.coordsAtPos(before)?.top === view.coordsAtPos(head)?.top;
			if (staysInRow) view.dispatch({ selection: { anchor: before } });
			return true;
		}
		default:
			return false;
	}
}

function takeKey(editor: VimEditor, state: VimState, key: string) {
	const view = viewOf(editor);
	if (state.insertMode) {
		if (key === "<Esc>") closeCompletion(view);
		return false;
	}

	const wait = waiting.get(view);
	if (!wait) return startKeys(view, editor, state, key);

	const typed = NAMED_KEYS[key] ?? key;
	if (typed.length !== 1) {
		waiting.delete(view);
		return true;
	}

	wait.keys += typed;
	if (wait.isComplete(wait.keys)) {
		waiting.delete(view);
		wait.run(wait.keys);
	}
	return true;
}

Vim.handleKey = (editor, key, origin) => {
	const state = editor.state.vim;
	const isTyped = origin !== MAPPING && state;
	if (!isTyped || !takeKey(editor as VimEditor, state, key)) {
		return handleKey.call(Vim, editor, key, origin);
	}

	const { isRecording, isPlaying, latestRegister } =
		Vim.getVimGlobalState_().macroModeState;
	if (isRecording && !isPlaying) {
		registers.getRegister(latestRegister).pushText(key);
	}
	return true;
};

const keepOnLetter = EditorView.updateListener.of(({ selectionSet, view }) => {
	const editor = getCM(view);
	const state = editor?.state.vim;
	const isNormal = state && !state.insertMode && !state.visualMode;
	if (!selectionSet || !isNormal || editor?.curOp) return;

	const { head, empty } = view.state.selection.main;
	const line = view.state.doc.lineAt(head);
	const isPastText = empty && head === line.to && line.length > 0;
	if (isPastText) view.dispatch({ selection: { anchor: head - 1 } });
});

const moveInList =
	(isForward: boolean): Command =>
	(view) => {
		if (completionStatus(view.state) === null) return false;

		moveCompletionSelection(isForward)(view);
		return true;
	};

const listKeys = Prec.highest(
	keymap.of([
		{ key: "Ctrl-n", run: moveInList(true) },
		{ key: "Ctrl-p", run: moveInList(false) },
	]),
);

const isPlain = () => window.localStorage.getItem(KEYS_SETTING) === "plain";

export const vimKeys = (own: VimSettings): Extension =>
	isPlain()
		? []
		: [
				clipboardReader,
				keepOnLetter,
				settings.of(own),
				vim(),
				listKeys,
				drawSelection(),
				EditorState.allowMultipleSelections.of(true),
			];
