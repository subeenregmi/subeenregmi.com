import { Vim } from "@replit/codemirror-vim";
import { surroundingAt } from "./surround";

const CLOSING: Record<string, string> = {
	"(": ")",
	b: ")",
	"{": "}",
	B: "}",
	"[": "]",
};
const BRACKETS = [..."(){}[]bB"];
const QUOTES = ['"', "'", "`"];
const CONTEXTS = ["operatorPending", "visual"];

interface TextObject {
	from: number;
	to: number;
	isLinewise?: boolean;
}

type FindObject = (text: string, position: number) => TextObject | null;

function defineObject(keys: string, find: FindObject) {
	const name = `object ${keys}`;

	Vim.defineMotion(name, (editor, head, motionArgs, { visualMode }) => {
		const text = editor.getValue();
		const found = find(text, editor.indexFromPos(head));
		if (!found) return null;

		const { from, to, isLinewise = false } = found;
		if (visualMode) {
			const last = Math.max(from, isLinewise ? to : to - 1);
			return [editor.posFromIndex(from), editor.posFromIndex(last)];
		}

		motionArgs.linewise = isLinewise;
		return [editor.posFromIndex(from), editor.posFromIndex(to)];
	});
	for (const context of CONTEXTS) {
		Vim.mapCommand(keys, "motion", name, {}, { context });
	}
}

for (const key of BRACKETS) {
	defineObject(`i${key}`, (text, position) => {
		const found = surroundingAt(text, position, CLOSING[key] ?? key);
		if (!found) return null;

		const from = found.open.to;
		const to = found.close.from;
		const inner = text.slice(from, to);
		const lineStart = inner.match(/^[ \t]*\n/)?.[0].length;
		const lineEnd = inner.match(/\n[ \t]*$/)?.[0].length;
		if (!lineStart || !lineEnd) return { from, to };

		const hasLines = lineStart + lineEnd <= inner.length;
		return hasLines
			? { from: from + lineStart, to: to - lineEnd, isLinewise: true }
			: null;
	});
}

for (const quote of QUOTES) {
	defineObject(`a${quote}`, (text, position) => {
		const found = surroundingAt(text, position, quote);
		if (!found) return null;

		const from = found.open.from;
		const { to } = found.close;
		const after = text.slice(to).match(/^[ \t]*/)?.[0].length ?? 0;
		const before = text.slice(0, from).match(/[ \t]*$/)?.[0].length ?? 0;
		return after > 0 ? { from, to: to + after } : { from: from - before, to };
	});
}

defineObject("it", (text, position) => {
	const found = surroundingAt(text, position, "t");

	return found && { from: found.open.to, to: found.close.from };
});

defineObject("at", (text, position) => {
	const found = surroundingAt(text, position, "t");

	return found && { from: found.open.from, to: found.close.to };
});

Vim.defineMotion("lastLetter", (editor, { line, ch }) => {
	const letters = editor.getLine(line).trimEnd().length;

	return editor.posFromIndex(
		editor.indexFromPos({ line, ch }) - ch + Math.max(0, letters - 1),
	);
});
Vim.mapCommand("g_", "motion", "lastLetter", { inclusive: true }, {});

Vim.defineMotion("paragraphEnd", (editor, head, motionArgs) => {
	const isBlank = (line: number) => editor.getLine(line).trim() === "";
	const last = editor.lastLine();

	let line = head.line;
	for (let count = 0; count < (motionArgs.repeat || 1); count++) {
		while (line < last && isBlank(line)) line++;
		while (line < last && !isBlank(line)) line++;
	}

	const end = isBlank(line) ? line - 1 : line;
	const indent = editor.getLine(head.line).search(/\S|$/);
	motionArgs.linewise = head.ch <= indent;
	const length = editor.getLine(end).length;
	return { ...head, line: end, ch: length };
});
Vim.mapCommand(
	"}",
	"motion",
	"paragraphEnd",
	{ forward: true },
	{ context: "operatorPending" },
);

Vim.defineOperator("delete", (editor, args, ranges) => {
	const registers = Vim.getRegisterController();
	const { registerName = "", linewise = false } = args;
	const isBlock = editor.state.vim?.visualBlock ?? false;
	const [range] = ranges;
	const ends = [range.anchor, range.head].map((position) =>
		editor.indexFromPos(position),
	);
	const from = Math.min(...ends);
	const to = Math.max(...ends);

	if (isBlock) {
		const text = editor.getSelection();
		editor.replaceSelections(ranges.map(() => ""));
		registers.pushText(registerName, "delete", text, linewise, true);
		return editor.posFromIndex(from);
	}

	const text = editor.getValue().slice(from, to);
	registers.pushText(registerName, "delete", text, linewise, false);

	const isPastEnd =
		Math.max(range.anchor.line, range.head.line) > editor.lastLine();
	const start = linewise && isPastEnd ? Math.max(0, from - 1) : from;
	editor.replaceRange("", editor.posFromIndex(start), editor.posFromIndex(to));

	const { line, ch } = editor.posFromIndex(start);
	const left = editor.getLine(line);
	const firstLetter = Math.max(0, left.search(/\S/));
	const lastColumn = Math.max(0, left.length - 1);
	const column = linewise ? firstLetter : Math.min(ch, lastColumn);
	return editor.posFromIndex(start - ch + column);
});
