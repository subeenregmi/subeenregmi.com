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

const EVENT = "site:language-server";
const CHECK_DELAY_MS = 250;
const IDLE_MS = 60_000;
const MAX_SUGGESTIONS = 200;
const WARM_UP_CHECK_MS = 100;
const MAX_WARM_UP_CHECKS = 100;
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
		completion: {
			completionItem: { documentationFormat: ["markdown"] },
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
	completionProvider: { resolveProvider: true },
	documentFormattingProvider: true,
	hoverProvider: true,
	signatureHelpProvider: { triggerCharacters: ["(", ","] },
	textDocumentSync: { change: 1, openClose: true },
};

type ServerName = "typescript" | "tailwind";

interface Position {
	line: number;
	character: number;
}

interface Suggestion {
	label: string;
	sortText?: string;
	labelDetails?: { description?: string };
	data?: object;
	textEdit?: { range: { start: Position; end: Position } };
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
	problems: Partial<Record<ServerName, object[]>>;
	check?: NodeJS.Timeout;
}

interface Server {
	process: ChildProcess;
	connection: MessageConnection;
}

function spawnTypescript() {
	const process = spawn("node_modules/.bin/tsc", ["--lsp", "--stdio"], {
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
	const typed = word.toLowerCase();

	const starts = ({ label }: Suggestion) =>
		label.toLowerCase().startsWith(typed);
	const hasLetters = ({ label }: Suggestion) => {
		let found = 0;
		for (const letter of label.toLowerCase()) {
			if (letter === typed[found]) found++;
		}

		return found === typed.length;
	};
	const isReady = ({ labelDetails }: Suggestion) =>
		typed !== "" || labelDetails?.description === undefined;

	const matching = items
		.filter((item) => hasLetters(item) && isReady(item))
		.sort(
			(a, b) =>
				Number(starts(b)) - Number(starts(a)) ||
				(a.sortText ?? a.label).localeCompare(b.sortText ?? b.label),
		);
	return { isIncomplete: true, items: matching.slice(0, MAX_SUGGESTIONS) };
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

			reply({ result: result ?? null });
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
		const typescript = spawnTypescript();
		const tailwind = spawnTailwind();
		this.#processes = [typescript.process, tailwind.process];
		for (const process of this.#processes) {
			process.on("error", () => this.#stopWith(process));
			process.on("exit", () => this.#stopWith(process));
		}

		tailwind.connection.onNotification(
			"textDocument/publishDiagnostics",
			({ uri, diagnostics }) => this.#report(uri, "tailwind", diagnostics),
		);
		this.#servers = {
			typescript: startServer(typescript),
			tailwind: startServer(tailwind).then(warmUpTailwind),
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

	#notify(method: string, params: object) {
		for (const server of Object.values(this.#servers ?? {})) {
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
					problems: {},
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
			case "textDocument/formatting":
			case "textDocument/signatureHelp":
				return this.#ask("typescript", method, params);
		}
	}

	async #suggest(params: {
		textDocument: { uri: string };
		position: Position;
	}) {
		const method = "textDocument/completion";
		const text = this.#files.get(params.textDocument.uri)?.text ?? "";

		const found =
			(await this.#ask<SuggestionList>("typescript", method, params)) ??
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
			this.#ask<{ items?: object[] }>("typescript", "textDocument/diagnostic", {
				textDocument: { uri },
			})
				.then((report) => this.#report(uri, "typescript", report?.items ?? []))
				.catch(() => {});
		}, CHECK_DELAY_MS);
	}

	#report(uri: string, server: ServerName, problems: object[]) {
		const file = this.#files.get(uri);
		if (!file) return;

		file.problems[server] = problems;
		this.#send(file.tab, {
			method: "textDocument/publishDiagnostics",
			params: {
				uri: uri.slice(ROOT.length),
				version: file.version,
				diagnostics: Object.values(file.problems).flat(),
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
