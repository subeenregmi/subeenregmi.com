import { tsxLanguage } from "@codemirror/lang-javascript";
import type { Diagnostic } from "@codemirror/lint";
import {
	hoverTooltips,
	LSPClient,
	LSPPlugin,
	serverDiagnostics,
	signatureHelp,
	type Transport,
	Workspace,
	type WorkspaceFile,
} from "@codemirror/lsp-client";
import {
	Compartment,
	type EditorState,
	Facet,
	StateEffect,
	StateField,
	Text,
} from "@codemirror/state";
import type { EditorView, ViewUpdate } from "@codemirror/view";
import { jsxOf } from "./jsx";

const EVENT = "site:language-server";
const COMPONENT_PATTERN = /^\/app\/components\/blog\/(\w+)\//;
const LANGUAGE = "typescriptreact";
const CODE_LANGUAGES = ["ts", "tsx", "typescript", LANGUAGE];
const TIMEOUT_MS = 20_000;
const FIRST_TYPE_ERROR = 2000;
const FIRST_MISSING_TYPE = 7000;
const USED_ABOVE_EXPORT = [2448, 2449, 2454];
const ERROR = 1;
const HINT = 4;

type CodeOf = (state: EditorState) => Text;

interface Position {
	line: number;
	character: number;
}

interface Report {
	uri: string;
	version: number;
	diagnostics: {
		range: { start: Position; end: Position };
		message: string;
		code?: number | string;
		severity?: number;
		source?: string;
	}[];
}

const sentCode = Facet.define<CodeOf, CodeOf>({
	combine: ([codeOf = ({ doc }) => doc]) => codeOf,
});

type OpenComponent = (folder: string) => void;

export const openComponent = Facet.define<OpenComponent, OpenComponent>({
	combine: ([open = () => {}]) => open,
});

const transport: Transport = {
	send: (message) => import.meta.hot?.send(EVENT, message),
	subscribe: (handler) => import.meta.hot?.on(EVENT, handler),
	unsubscribe: (handler) => import.meta.hot?.off(EVENT, handler),
};

class OpenFile implements WorkspaceFile {
	version = 0;

	constructor(
		readonly uri: string,
		readonly languageId: string,
		readonly view: EditorView,
		public doc: Text,
	) {}

	getView = () => this.view;
}

const codeIn = ({ state }: EditorView) => state.facet(sentCode)(state);

class OpenFiles extends Workspace {
	files: OpenFile[] = [];

	openFile(uri: string, languageId: string, view: EditorView) {
		const file = new OpenFile(uri, languageId, view, codeIn(view));
		this.files.push(file);
		this.client.didOpen(file);
	}

	closeFile(uri: string, view: EditorView) {
		this.files = this.files.filter((file) => file.view !== view);
		this.client.didClose(uri);
	}

	async displayFile(uri: string) {
		const [, folder] = uri.match(COMPONENT_PATTERN) ?? [];
		const view = this.files.find((file) => file.view.hasFocus)?.view;
		if (folder) view?.state.facet(openComponent)(folder);

		return null;
	}

	syncFiles() {
		return this.files.flatMap((file) => {
			const plugin = LSPPlugin.get(file.view);
			const code = codeIn(file.view);
			if (!plugin || code.eq(file.doc)) return [];

			const update = {
				file,
				prevDoc: file.doc,
				changes: plugin.unsyncedChanges,
			};
			file.doc = code;
			file.version++;
			plugin.clear();

			return [update];
		});
	}
}

const setTagProblems = StateEffect.define<Diagnostic[]>();

export const tagProblems = StateField.define<Diagnostic[]>({
	create: () => [],
	update(problems, { changes, effects }) {
		const reported = effects.find((effect) => effect.is(setTagProblems));
		if (reported) return reported.value;

		return problems.map((problem) => ({
			...problem,
			from: changes.mapPos(problem.from),
			to: changes.mapPos(problem.to),
		}));
	},
});

export const hasNewTagProblems = ({ transactions }: ViewUpdate) =>
	transactions.some(({ effects }) =>
		effects.some((effect) => effect.is(setTagProblems)),
	);

function showTagProblems(
	{ workspace }: LSPClient,
	{ uri, version, diagnostics }: Report,
) {
	const file = workspace.getFile(uri);
	const view = file?.getView();
	if (!view?.state.field(tagProblems, false)) return false;

	if (file?.version !== version || !codeIn(view).eq(file.doc)) return true;

	const { doc } = view.state;
	const positionOf = ({ line, character }: Position) => {
		const { from, to } = doc.line(line + 1);

		return Math.min(from + character, to);
	};
	const problems = diagnostics
		.filter(({ range, severity, source, code }) => {
			const isInText = range.end.line < doc.lines;
			const number = Number(code);
			const isTypeError =
				number >= FIRST_TYPE_ERROR &&
				number < FIRST_MISSING_TYPE &&
				!USED_ABOVE_EXPORT.includes(number);
			const isMistake = source !== "ts" || isTypeError;

			return isInText && isMistake && severity !== HINT;
		})
		.map(
			({ range, message, severity }): Diagnostic => ({
				from: positionOf(range.start),
				to: positionOf(range.end),
				message,
				severity: severity === ERROR ? "error" : "warning",
			}),
		);
	view.dispatch({ effects: setTagProblems.of(problems) });
	return true;
}

let client: LSPClient | undefined;

function languageClient() {
	client ??= new LSPClient({
		timeout: TIMEOUT_MS,
		highlightLanguage: (name) =>
			CODE_LANGUAGES.includes(name) ? tsxLanguage : null,
		workspace: (owner) => new OpenFiles(owner),
		notificationHandlers: {
			"textDocument/publishDiagnostics": showTagProblems,
		},
		extensions: [serverDiagnostics(), hoverTooltips(), signatureHelp()],
	}).connect(transport);

	return client;
}

const tagHelp = new Compartment();
export const noTagHelp = tagHelp.of([]);

export function startTagHelp(view: EditorView) {
	if (LSPPlugin.get(view) || jsxOf(view.state) === null) return;

	const uri = `/blogs/post-${Date.now()}.tsx`;
	view.dispatch({
		effects: tagHelp.reconfigure([
			sentCode.of((state) => jsxOf(state) ?? Text.empty),
			languageClient().plugin(uri, LANGUAGE),
		]),
	});
}

export const codeHelp = (path: string) =>
	languageClient().plugin(`/${path}`, LANGUAGE);
