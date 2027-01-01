import { type ChildProcess, fork, spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import type { Plugin, WebSocketClient } from "vite";
import {
	createMessageConnection,
	IPCMessageReader,
	IPCMessageWriter,
	type MessageConnection,
	StreamMessageReader,
	StreamMessageWriter,
} from "vscode-jsonrpc/node";
import {
	missingFiles,
	suggestFiles,
} from "./app/routes/editor/fileNames.server.ts";
import { matchedLetters } from "./app/routes/editor/matching.ts";

const EVENT = "site:language-server";
const CHECK_DELAY_MS = 250;
const REPORT_WAIT_MS = 1000;
const IDLE_MS = 60_000;
const MAX_SUGGESTIONS = 200;
const REACT_PROPS = ["children?", "key?", "ref?"];
const WARM_UP_CHECK_MS = 100;
const MAX_WARM_UP_CHECKS = 100;
const COMPONENT_PATH = "/app/components/blog/";
const WATCHED_PATTERN = /\.(?:css|tsx?)$/;
const WATCH_TYPES: Record<string, number> = { add: 1, change: 2, unlink: 3 };

const ROOT = pathToFileURL(process.cwd()).href;
const SETTINGS: Record<string, object> = {
	editor: { tabSize: 4 },
	tailwindCSS: {
		classAttributes: ["class", "className"],
		classFunctions: ["cn"],
		emmetCompletions: false,
		experimental: {},
		files: { exclude: ["**/node_modules/**"] },
		includeLanguages: {},
		lint: { cssConflict: "warning", suggestCanonicalClasses: "ignore" },
		showPixelEquivalents: true,
		rootFontSize: 16,
		validate: true,
	},
};
const CLIENT_CAPABILITIES = {
	textDocument: {
		codeAction: {
			codeActionLiteralSupport: {
				codeActionKind: { valueSet: ["quickfix", "source"] },
			},
		},
		completion: {
			completionItem: {
				documentationFormat: ["markdown"],
				snippetSupport: true,
			},
		},
		diagnostic: {},
		hover: { contentFormat: ["markdown"] },
		publishDiagnostics: {},
		signatureHelp: {
			signatureInformation: { documentationFormat: ["markdown"] },
		},
	},
	workspace: { configuration: true, didChangeWatchedFiles: {} },
};
const SERVER_CAPABILITIES = {
	codeActionProvider: true,
	colorProvider: true,
	completionProvider: { resolveProvider: true },
	definitionProvider: true,
	documentFormattingProvider: true,
	hoverProvider: true,
	renameProvider: true,
	signatureHelpProvider: { triggerCharacters: ["(", ","] },
	textDocumentSync: { change: 1, openClose: true },
};

type ServerName = "biome" | "tailwind" | "typescript";

interface Position {
	line: number;
	character: number;
}

interface Suggestion {
	label: string;
	sortText?: string;
	labelDetails?: { description?: string };
	data?: object;
	textEdit?: { range: Range };
}

interface Range {
	start: Position;
	end: Position;
}

interface Problem {
	range: Range;
	message: string;
}

interface Report {
	version: number;
	problems: Problem[];
}

interface CodeAction {
	kind?: string;
	title: string;
	edit?: object;
}

interface SuggestionList {
	isIncomplete: boolean;
	items: Suggestion[];
}

interface OpenFile {
	tab: WebSocketClient;
	text: string;
	version: number;
	sentVersion: number;
	reports: Partial<Record<ServerName | "site", Report>>;
	check?: NodeJS.Timeout;
	sending?: NodeJS.Timeout;
}

interface Notice {
	textDocument?: { uri: string; [key: string]: unknown };
	[key: string]: unknown;
}

interface Server {
	process: ChildProcess;
	connection: MessageConnection;
}

function spawnServer(command: string, options: string[]) {
	const process = spawn(`node_modules/.bin/${command}`, options, {
		stdio: ["pipe", "pipe", "ignore"],
	});
	const reader = new StreamMessageReader(process.stdout);
	const writer = new StreamMessageWriter(process.stdin);

	return { process, connection: createMessageConnection(reader, writer) };
}

function spawnTailwind() {
	const command = "node_modules/.bin/tailwindcss-language-server";
	const process = fork(command, ["--node-ipc"], { silent: true });
	const reader = new IPCMessageReader(process);
	const writer = new IPCMessageWriter(process);

	return { process, connection: createMessageConnection(reader, writer) };
}

async function startServer({ connection }: Server) {
	connection.onRequest("workspace/configuration", ({ items }) =>
		items.map(({ section }: { section: string }) => SETTINGS[section] ?? null),
	);
	connection.onRequest(() => null);
	connection.listen();

	await connection.sendRequest("initialize", {
		processId: process.pid,
		rootUri: ROOT,
		workspaceFolders: [{ uri: ROOT, name: "site" }],
		capabilities: CLIENT_CAPABILITIES,
	});
	connection.sendNotification("initialized", {});

	return connection;
}

async function warmUpTailwind(connection: MessageConnection) {
	const textDocument = { uri: `${ROOT}/app/warmUp.tsx` };
	const text = '<p className="p" />';
	connection.sendNotification("textDocument/didOpen", {
		textDocument: {
			...textDocument,
			text,
			languageId: "typescriptreact",
			version: 0,
		},
	});

	const position = { line: 0, character: text.indexOf('" />') };
	for (let check = 0; check < MAX_WARM_UP_CHECKS; check++) {
		const classes = await connection.sendRequest("textDocument/completion", {
			textDocument,
			position,
		});
		if (classes) break;

		await wait(WARM_UP_CHECK_MS);
	}
	connection.sendNotification("textDocument/didClose", { textDocument });

	return connection;
}

const isReactProp = ({ label }: Suggestion) =>
	Number(REACT_PROPS.includes(label));

const isOverlapping = (a: Range, b: Range) =>
	a.start.line <= b.end.line && a.end.line >= b.start.line;

function closestItems(
	{ items }: SuggestionList,
	text: string,
	{ line, character }: Position,
): SuggestionList {
	const before = (text.split("\n")[line] ?? "").slice(0, character);
	const start = items[0]?.textEdit?.range.start.character;
	const word = start
		? before.slice(start)
		: (before.match(/[\w$-]*$/)?.[0] ?? "");
	const isReady = ({ labelDetails }: Suggestion) =>
		word !== "" || labelDetails?.description === undefined;

	const matching = items.filter(isReady).flatMap((item) => {
		const letters = matchedLetters(item.label, word);
		if (!letters) return [];

		const closeness =
			Number(item.label.startsWith(word)) +
			Number(item.label.toLowerCase().startsWith(word.toLowerCase()));
		return [{ item, closeness, lastLetter: letters.at(-1) ?? 0 }];
	});
	const closestFirst = matching.sort(
		(a, b) =>
			b.closeness - a.closeness ||
			a.lastLetter - b.lastLetter ||
			isReactProp(a.item) - isReactProp(b.item) ||
			(a.item.sortText ?? "").localeCompare(b.item.sortText ?? "") ||
			a.item.label.localeCompare(b.item.label),
	);

	const closest = closestFirst.slice(0, MAX_SUGGESTIONS);
	return { isIncomplete: true, items: closest.map(({ item }) => item) };
}

function withSitePaths(method: string, result: object | null) {
	const isSentBack = method === "textDocument/completion";
	if (isSentBack) return result;

	return JSON.parse(JSON.stringify(result).replaceAll(`"${ROOT}/`, '"/'));
}

class LanguageBridge {
	#files = new Map<string, OpenFile>();
	#tabs = new Set<WebSocketClient>();
	#servers?: Record<ServerName, Promise<MessageConnection>>;
	#processes: ChildProcess[] = [];
	#idle?: NodeJS.Timeout;

	async receive(message: string, tab: WebSocketClient) {
		this.#watchTab(tab);
		const { id, method, params } = JSON.parse(message);
		const { uri } = params?.textDocument ?? {};
		if (uri) params.textDocument.uri = ROOT + uri;

		const reply = (answer: object) => {
			if (id === undefined) return;

			this.#send(tab, { id, ...answer });
		};

		try {
			if (!this.#servers) this.#startServers();
			const result =
				method === "initialize"
					? { capabilities: SERVER_CAPABILITIES }
					: await this.#answer(method, params, tab);

			reply({ result: withSitePaths(method, result ?? null) });
		} catch (error) {
			reply({ error: { code: -32603, message: (error as Error).message } });
		}
	}

	noteFileChange(event: string, path: string) {
		const type = WATCH_TYPES[event];
		const isWatched = type && WATCHED_PATTERN.test(path);
		if (!isWatched) return;

		this.#notify("workspace/didChangeWatchedFiles", {
			changes: [{ uri: pathToFileURL(path).href, type }],
		});
		for (const uri of this.#files.keys()) this.#checkSoon(uri);
	}

	stop() {
		for (const process of this.#processes) process.kill();
		this.#processes = [];
		this.#servers = undefined;
	}

	#send(tab: WebSocketClient, message: object) {
		tab.send(EVENT, JSON.stringify({ jsonrpc: "2.0", ...message }));
	}

	#watchTab(tab: WebSocketClient) {
		clearTimeout(this.#idle);
		if (this.#tabs.has(tab)) return;

		this.#tabs.add(tab);
		tab.socket.on("close", () => {
			this.#tabs.delete(tab);
			for (const [uri, file] of this.#files) {
				if (file.tab === tab) this.#closeFile(uri);
			}

			if (this.#tabs.size > 0) return;

			this.#idle = setTimeout(() => this.stop(), IDLE_MS).unref();
		});
	}

	#startServers() {
		const biome = spawnServer("biome", ["lsp-proxy"]);
		const tailwind = spawnTailwind();
		const typescript = spawnServer("tsc", ["--lsp", "--stdio"]);
		this.#processes = [biome.process, tailwind.process, typescript.process];
		for (const process of this.#processes) {
			process.on("error", () => this.#stopWith(process));
			process.on("exit", () => this.#stopWith(process));
		}

		for (const [name, { connection }] of Object.entries({ biome, tailwind })) {
			connection.onNotification(
				"textDocument/publishDiagnostics",
				({ uri, version, diagnostics }) =>
					this.#report(uri, name as ServerName, diagnostics, version),
			);
		}
		this.#servers = {
			biome: startServer(biome),
			tailwind: startServer(tailwind).then(warmUpTailwind),
			typescript: startServer(typescript),
		};
		for (const [uri, file] of this.#files) this.#showFile(uri, file);
	}

	#stopWith(process: ChildProcess) {
		if (this.#processes.includes(process)) this.stop();
	}

	async #ask<Answer>(server: ServerName, method: string, params: object) {
		const connection = await this.#servers?.[server];

		return connection?.sendRequest<Answer | null>(method, params) ?? null;
	}

	#notify(method: string, params: Notice) {
		const isPost = params.textDocument?.uri.includes(COMPONENT_PATH) === false;
		const servers = Object.entries(this.#servers ?? {}).filter(
			([name]) => name !== "biome" || !isPost,
		);

		for (const [, server] of servers) {
			server
				.then((connection) => connection.sendNotification(method, params))
				.catch(() => {});
		}
	}

	async #answer(
		method: string,
		// biome-ignore lint/suspicious/noExplicitAny: the messages have many shapes
		params: any,
		tab: WebSocketClient,
	) {
		const uri = params?.textDocument?.uri;

		switch (method) {
			case "textDocument/didOpen": {
				const { text, version } = params.textDocument;
				return this.#openFile(uri, {
					tab,
					text,
					version,
					sentVersion: 0,
					reports: {},
				});
			}
			case "textDocument/didChange": {
				const { version } = params.textDocument;
				const { text } = params.contentChanges.at(-1);
				return this.#changeFile(uri, { tab, text, version });
			}
			case "textDocument/didClose":
				if (this.#files.get(uri)?.tab === tab) this.#closeFile(uri);
				return;
			case "textDocument/completion":
				return this.#suggest(params);
			case "completionItem/resolve": {
				const isClass = params.data && "_projectKey" in params.data;
				return this.#ask(isClass ? "tailwind" : "typescript", method, params);
			}
			case "textDocument/hover":
				return (
					(await this.#ask("typescript", method, params)) ??
					this.#ask("tailwind", method, params)
				);
			case "textDocument/codeAction":
				return this.#fixes(params);
			case "textDocument/documentColor":
				return this.#ask("tailwind", method, params);
			case "textDocument/formatting":
				return this.#ask("biome", method, params);
			case "textDocument/rename":
				return this.#rename(params);
			case "textDocument/definition":
			case "textDocument/signatureHelp":
				return this.#ask("typescript", method, params);
		}
	}

	async #fixes(params: {
		textDocument: { uri: string };
		range: Range;
		context: { only?: string[] };
	}) {
		const { uri } = params.textDocument;
		const { reports = {} } = this.#files.get(uri) ?? {};
		const isComponent = uri.includes(COMPONENT_PATH);
		const isWholeFile = params.context.only !== undefined;
		const servers: ServerName[] = isWholeFile
			? ["biome"]
			: ["typescript", "tailwind", ...(isComponent ? ["biome" as const] : [])];

		const found = await Promise.all(
			servers.map((server) => {
				const { problems = [] } = reports[server] ?? {};
				const diagnostics = problems.filter(({ range }) =>
					isOverlapping(range, params.range),
				);
				const context = { ...params.context, diagnostics };

				return this.#ask<CodeAction[]>(server, "textDocument/codeAction", {
					...params,
					context,
				});
			}),
		);
		return found
			.flatMap((fixes) => fixes ?? [])
			.filter(({ edit }) => edit !== undefined);
	}

	async #rename(params: object) {
		const renamed = await this.#ask<{ changes?: object }>(
			"typescript",
			"textDocument/rename",
			params,
		);
		const files = Object.keys(renamed?.changes ?? {});
		if (files.length > 1) {
			throw new Error("other files use this name too");
		}

		return renamed;
	}

	async #suggest(params: {
		textDocument: { uri: string };
		position: Position;
	}) {
		const method = "textDocument/completion";
		const { uri } = params.textDocument;
		const text = this.#files.get(uri)?.text ?? "";

		const found =
			(await this.#ask<SuggestionList>("typescript", method, params)) ??
			suggestFiles(uri, text, params.position) ??
			(await this.#ask<SuggestionList>("tailwind", method, params));
		return found && closestItems(found, text, params.position);
	}

	#openFile(uri: string, file: OpenFile) {
		if (this.#files.has(uri)) return this.#changeFile(uri, file);

		this.#files.set(uri, file);
		this.#showFile(uri, file);
	}

	#showFile(uri: string, file: OpenFile) {
		this.#notify("textDocument/didOpen", {
			textDocument: {
				uri,
				languageId: "typescriptreact",
				text: file.text,
				version: file.sentVersion,
			},
		});
		this.#checkSoon(uri);
	}

	#changeFile(uri: string, change: Pick<OpenFile, "tab" | "text" | "version">) {
		const file = this.#files.get(uri);
		if (!file) return;

		const { tab, text, version } = change;
		Object.assign(file, { tab, text, version });
		file.sentVersion++;
		this.#notify("textDocument/didChange", {
			textDocument: { uri, version: file.sentVersion },
			contentChanges: [{ text: file.text }],
		});
		this.#checkSoon(uri);
	}

	#closeFile(uri: string) {
		clearTimeout(this.#files.get(uri)?.check);
		this.#files.delete(uri);
		this.#notify("textDocument/didClose", { textDocument: { uri } });
	}

	#checkSoon(uri: string) {
		const file = this.#files.get(uri);
		if (!file) return;

		clearTimeout(file.check);
		file.check = setTimeout(() => {
			const { sentVersion, text } = file;
			this.#report(uri, "site", missingFiles(text), sentVersion);
			this.#ask<{ items?: Problem[] }>(
				"typescript",
				"textDocument/diagnostic",
				{ textDocument: { uri } },
			)
				.then((answer) =>
					this.#report(uri, "typescript", answer?.items ?? [], sentVersion),
				)
				.catch(() => {});
		}, CHECK_DELAY_MS);
	}

	#report(
		uri: string,
		server: ServerName | "site",
		problems: Problem[],
		version?: number,
	) {
		const file = this.#files.get(uri);
		if (!file || (version ?? file.sentVersion) !== file.sentVersion) return;

		file.reports[server] = { version: file.sentVersion, problems };
		clearTimeout(file.sending);

		const isComplete = Object.values(file.reports).every(
			(report) => report.version === file.sentVersion,
		);
		if (isComplete) this.#sendProblems(uri);
		else {
			const send = () => this.#sendProblems(uri);
			file.sending = setTimeout(send, REPORT_WAIT_MS);
		}
	}

	#sendProblems(uri: string) {
		const file = this.#files.get(uri);
		if (!file) return;

		const diagnostics = Object.values(file.reports)
			.filter(({ version }) => version === file.sentVersion)
			.flatMap(({ problems }) => problems);
		this.#send(file.tab, {
			method: "textDocument/publishDiagnostics",
			params: {
				uri: uri.slice(ROOT.length),
				version: file.version,
				diagnostics,
			},
		});
	}
}

export const languageServers = (): Plugin => ({
	name: "language-servers",
	apply: "serve",
	configureServer({ ws, watcher }) {
		const bridge = new LanguageBridge();

		ws.on(EVENT, (message: string, tab) => bridge.receive(message, tab));
		watcher.on("all", (event, path) => bridge.noteFileChange(event, path));
		process.on("exit", () => bridge.stop());
	},
});
