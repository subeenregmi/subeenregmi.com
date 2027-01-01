import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { on, once } from "node:events";
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout } from "node:timers/promises";
import { markdown } from "@codemirror/lang-markdown";
import { EditorState } from "@codemirror/state";
import { runnerImport } from "vite";
import { titleIn, withMetadata } from "../app/routes/editor/postFile.ts";

const SITE_FILES = [
	"app",
	"blogs",
	"citations.ts",
	"figures.ts",
	"highlighting.ts",
	"languageServers.ts",
	"mdxOptions.ts",
	"package.json",
	"publishedPosts.ts",
	"react-router.config.ts",
	"tsconfig.json",
	"vite.config.ts",
];

const WATCH_MS = 400;
const ANSWER_MS = 20_000;

const SUGGESTED_TEST_POST = `export const metadata = {
	title: "Suggested post",
	description: "A test post.",
	date: new Date(Date.UTC(2020, 0, 1)),
}

Text.
`;

const FAKE_WEB = `
const { fetch } = globalThis;
const answers = {
	"https://doi.org/10.1234/test": " @article{Doe_1999, title={The Test Paper}, author={Doe, Jane}, year={1999}, keywords={a, b}, DOI={10.1234/test} }",
	"https://page.example/post": "<title>A Page &amp; More</title><meta name='author' content='Ann Roe'>",
};
globalThis.fetch = async (url, options) => {
	if (String(url).startsWith("http://localhost")) return fetch(url, options);

	const answer = answers[String(url)];
	return new Response(answer ?? "<title>Not found</title>", {
		status: answer ? 200 : 404,
	});
};
`;

let testSite: string;
let testServer: ChildProcess;
let testUrl: string;

const testFile = (path: string) => join(testSite, path);

const readTestFile = (path: string) => readFileSync(testFile(path), "utf8");

async function sendTestRequest(path: string, method: string, body?: BodyInit) {
	const response = await fetch(`${testUrl}${path}`, { method, body });

	return { status: response.status, result: await response.json() };
}

async function importTestModule<Module>(name: string) {
	const { module } = await runnerImport<Module>(`/app/routes/editor/${name}`, {
		configFile: false,
		resolve: { tsconfigPaths: true },
	});

	return module;
}

const testPost = (changes: object = {}) => ({
	title: "Bob's post",
	description: "A test post.",
	date: "2020-02-03",
	body: "text",
	...changes,
});

const saveTestPost = (
	uri: string,
	changes?: object,
	saved: object | null = null,
) =>
	sendTestRequest(
		`/api/posts/${uri}`,
		"PUT",
		JSON.stringify({ post: testPost(changes), saved }),
	);

async function openTestSocket() {
	const client = await fetch(`${testUrl}/@vite/client`);
	const [, token] = (await client.text()).match(/wsToken = "(.*?)"/) ?? [];
	const socket = new WebSocket(`${testUrl}?token=${token}`, "vite-hmr");
	await once(socket, "message");

	return socket;
}

async function openTestLanguageClient() {
	const socket = await openTestSocket();
	const event = "site:language-server";
	const problems = new Set<string>();
	socket.addEventListener("message", ({ data }) => {
		const message = JSON.parse(data);
		if (message.event !== event) return;

		const { params } = JSON.parse(message.data);
		for (const problem of params?.diagnostics ?? []) {
			problems.add(problem.message);
		}
	});

	const tell = (id: number | undefined, method: string, params: object) =>
		socket.send(
			JSON.stringify({
				type: "custom",
				event,
				data: JSON.stringify({ id, method, params }),
			}),
		);
	const ask = async (id: number, method: string, params: object) => {
		tell(id, method, params);
		for await (const [{ data }] of on(socket, "message", {
			signal: AbortSignal.timeout(ANSWER_MS),
		})) {
			const message = JSON.parse(data);
			if (message.event !== event) continue;

			const answer = JSON.parse(message.data);
			if (answer.id === id) return answer.result ?? answer.error?.message;
		}
	};

	return { tell, ask, problems, close: () => socket.close() };
}

before(async () => {
	testSite = mkdtempSync(join(tmpdir(), "editor-test-"));

	for (const file of SITE_FILES) {
		cpSync(file, testFile(file), { recursive: true });
	}
	mkdirSync(testFile("public/images"), { recursive: true });
	mkdirSync(testFile("app/components/blog/testChart"), { recursive: true });
	writeFileSync(
		testFile("app/components/blog/testChart/index.tsx"),
		"export default ({ size }: { size?: number }) => <p>{size}</p>;",
	);
	symlinkSync(resolve("node_modules"), testFile("node_modules"));
	writeFileSync(testFile("blogs/test-suggested.mdx"), SUGGESTED_TEST_POST);

	testServer = spawn("node_modules/.bin/react-router", ["dev"], {
		cwd: testSite,
		env: {
			...process.env,
			NODE_ENV: "development",
			NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(FAKE_WEB)}`,
			NO_COLOR: "1",
		},
	});

	testUrl = await new Promise((found) => {
		testServer.stdout?.on("data", (output) => {
			const url = String(output).match(/http:\/\/localhost:\d+/)?.[0];
			if (url) found(url);
		});
	});
});

after(() => {
	testServer.kill();
	rmSync(testSite, { recursive: true });
});

test("a new post on a freshly started site does not reload the page", async () => {
	const openTestStyles = async () => {
		const headers = { "Sec-Fetch-Dest": "script" };
		await (await fetch(`${testUrl}/app/app.css`, { headers })).text();
	};
	const file = testFile("blogs/test-unread.mdx");
	writeFileSync(file, SUGGESTED_TEST_POST);
	await setTimeout(WATCH_MS);
	await openTestStyles();

	const socket = await openTestSocket();
	const messages: string[] = [];
	socket.addEventListener("message", ({ data }) => {
		messages.push(JSON.parse(data).type);
	});
	writeFileSync(file, `${SUGGESTED_TEST_POST}More.\n`);
	await setTimeout(WATCH_MS);
	socket.close();

	assert.ok(messages.includes("update"));
	assert.ok(!messages.includes("full-reload"));
});

test("a save writes the post file, wrapped at 80 columns", async () => {
	const longLine = `${"word ".repeat(20)}end`;

	await saveTestPost("test-save", { body: `${longLine}\n\n- item` });

	assert.equal(
		readTestFile("blogs/test-save.mdx"),
		`export const metadata = {
    title: 'Bob\\'s post',
    description: 'A test post.',
    date: new Date(Date.UTC(2020, 1, 3)),
}

word word word word word word word word word word word word word word word word
word word word word end

- item
`,
	);
});

test("a post opens with its wrapped lines joined", async () => {
	const longLine = `${"open ".repeat(20)}end`;
	await saveTestPost("test-open", { body: longLine });

	const editor = await fetch(`${testUrl}/editor/test-open`);

	assert.match(await editor.text(), new RegExp(longLine));
});

test("broken text keeps the last good file", async () => {
	const { result: saved } = await saveTestPost("test-broken");

	const broken = await saveTestPost(
		"test-broken",
		{ body: "text\n\n\\cite{nobody}" },
		saved,
	);

	assert.deepEqual(broken, {
		status: 409,
		result: { message: 'line 3: There is no paper named "nobody".' },
	});
	assert.match(readTestFile("blogs/test-broken.mdx"), /\n\ntext\n$/);
});

test("a name or component that does not exist is refused with its line", async () => {
	const { result: saved } = await saveTestPost("test-names");
	const save = async (body: string) =>
		(await saveTestPost("test-names", { body }, saved)).result.message;

	assert.deepEqual(
		[
			await save(
				"my missing list\n\nIs <TestChart size={missing}>x</TestChart>",
			),
			await save("a\n\nb\n\n<NoSuch />"),
			await save("{[].at(0).size}"),
		],
		[
			"line 3: missing is not defined",
			"line 5: there is no component <NoSuch />",
			"Cannot read properties of undefined (reading 'size')",
		],
	);
	assert.match(readTestFile("blogs/test-names.mdx"), /\n\ntext\n$/);
});

test("a post can use its own names, its metadata and real imports", async () => {
	const { status } = await saveTestPost("test-own-names", {
		body: `<TestChart size={own} /> is {metadata.title}

export const own = 1;`,
	});
	const save = async (from: string) => {
		const body = `Text.\n\nimport Own from "${from}";\n\n<Own />`;
		const { result } = await saveTestPost(`test-import-${from.length}`, {
			body,
		});

		return result.message;
	};

	assert.equal(status, 200);
	assert.deepEqual(
		[await save("../app/components/blog/testChart"), await save("@/missing")],
		[undefined, 'line 3: the site cannot import "@/missing"'],
	);
});

test("an edited component shows on the post page", async () => {
	const component = testFile("app/components/blog/testLabel/index.tsx");
	mkdirSync(dirname(component));
	writeFileSync(component, "export default () => <p>first label</p>;");
	const readLabel = async () => {
		await setTimeout(WATCH_MS);
		const page = await fetch(`${testUrl}/blog/test-label`);

		return (await page.text()).match(/(?:first|new) label/)?.[0];
	};
	await setTimeout(WATCH_MS);
	await saveTestPost("test-label", { body: "<TestLabel />" });

	const before = await readLabel();
	writeFileSync(component, "export default () => <p>new label</p>;");
	const after = await readLabel();

	assert.deepEqual([before, after], ["first label", "new label"]);
});

test("an old page cannot save over newer text", async () => {
	const first = await saveTestPost("test-stale", { body: "first" });
	await saveTestPost("test-stale", { body: "second" }, first.result);

	const stale = await saveTestPost("test-stale", { body: "old" }, first.result);

	assert.deepEqual(stale, {
		status: 409,
		result: { message: "the post changed on disk, reload the page to see it" },
	});
	assert.match(readTestFile("blogs/test-stale.mdx"), /\n\nsecond\n$/);
});

test("a post cannot take the URL of another post", async () => {
	await saveTestPost("test-taken", { body: "taken" });
	const other = await saveTestPost("test-other");

	writeFileSync(testFile("blogs/test-library.bib"), "@book{old, title={Old}}");

	const moved = await saveTestPost("test-taken", {}, other.result);
	const movedOnLibrary = await saveTestPost("test-library", {}, other.result);
	const fresh = await saveTestPost("test-library", { body: "\\cite{old}" });

	const refusal = {
		status: 409,
		result: { message: "another post already uses this URL" },
	};
	assert.deepEqual([moved, movedOnLibrary], [refusal, refusal]);
	assert.equal(fresh.status, 200);
	assert.match(readTestFile("blogs/test-taken.mdx"), /\n\ntaken\n$/);
});

test("a save does not reload the page after the post file was replaced", async () => {
	const openTestTab = async () => {
		const scripts = [
			"/app/app.css",
			"/app/routes/blogs/blogs.tsx",
			"/app/blogs.ts",
			"/blogs/test-again.mdx",
		];
		for (const path of scripts) {
			const headers = { "Sec-Fetch-Dest": "script" };
			await (await fetch(`${testUrl}${path}`, { headers })).text();
		}
	};
	await saveTestPost("test-again");
	await openTestTab();
	rmSync(testFile("blogs/test-again.mdx"));
	await setTimeout(WATCH_MS);
	await openTestTab();
	const { result: saved } = await saveTestPost("test-again");
	await setTimeout(WATCH_MS);
	await openTestTab();

	const socket = await openTestSocket();
	const messages: string[] = [];
	socket.addEventListener("message", ({ data }) => {
		messages.push(JSON.parse(data).type);
	});
	await saveTestPost("test-again", { body: "more" }, saved);
	await setTimeout(WATCH_MS);
	socket.close();

	assert.deepEqual([...new Set(messages)].sort(), ["custom", "update"]);
});

test("the post page never shows the words from before a save", async () => {
	const { result: saved } = await saveTestPost("test-words", {
		body: "old words",
	});
	await setTimeout(WATCH_MS);
	const url = `${testUrl}/blog/test-words`;
	const headers = { Accept: "text/html" };
	assert.match(await (await fetch(url, { headers })).text(), /old words/);

	await saveTestPost("test-words", { body: "new words" }, saved);
	const atOnce = await fetch(url, { headers });
	await setTimeout(WATCH_MS);
	const later = await fetch(url, { headers });

	assert.doesNotMatch(await atOnce.text(), /old words/);
	assert.match(await later.text(), /new words/);
});

test("a changed URL moves the post and its references", async () => {
	const { result: saved } = await saveTestPost("test-before");
	writeFileSync(testFile("blogs/test-before.bib"), "@book{kept, title={Kept}}");

	await saveTestPost("test-after", { body: "See \\cite{kept}." }, saved);

	assert.equal(existsSync(testFile("blogs/test-before.mdx")), false);
	assert.equal(existsSync(testFile("blogs/test-before.bib")), false);
	assert.match(
		readTestFile("blogs/test-after.mdx"),
		/\n\nSee \\cite\{kept\}\.\n$/,
	);
	assert.equal(
		readTestFile("blogs/test-after.bib"),
		"@book{kept, title={Kept}}",
	);
});

test("the eye hides a post, a save keeps it hidden, and the eye shows it", async () => {
	const toggle = (hidden: boolean) =>
		sendTestRequest("/api/posts/test-eye", "PATCH", JSON.stringify({ hidden }));
	await saveTestPost("test-eye");
	const shown = readTestFile("blogs/test-eye.mdx");

	const { result: saved } = await toggle(true);
	const hidden = readTestFile("blogs/test-eye.mdx");
	const editor = await fetch(`${testUrl}/editor/test-eye`);
	await saveTestPost("test-eye", { hidden: true }, saved);
	const savedAgain = readTestFile("blogs/test-eye.mdx");
	await toggle(false);

	assert.equal(hidden, shown.replace("\n}", "\n    hidden: true,\n}"));
	assert.match(await editor.text(), /aria-label="hidden, show this post/);
	assert.equal(savedAgain, hidden);
	assert.equal(readTestFile("blogs/test-eye.mdx"), shown);
});

test("the local site does not count visits", async () => {
	const page = await fetch(`${testUrl}/blogs`);

	assert.doesNotMatch(await page.text(), /umami/);
});

test("a whole file is saved as written and read back as a post", async () => {
	const url = "/api/posts/test-file";
	const { result: saved } = await saveTestPost("test-file");
	const text = `export const metadata = {
    title: "Own title", // mine
    description: "Own words",
    date: new Date("2021-04-05"),
    hidden: true,
}

One
two.
`;

	const written = await sendTestRequest(
		url,
		"PUT",
		JSON.stringify({ text, saved }),
	);
	const file = await sendTestRequest(url, "GET");
	const post = await sendTestRequest(url, "POST", JSON.stringify({ text }));

	assert.deepEqual(written.result.metadata, {
		title: "Own title",
		description: "Own words",
		date: "2021-04-05",
		hidden: true,
	});
	assert.equal(readTestFile("blogs/test-file.mdx"), text);
	assert.equal(file.result.text, text);
	assert.deepEqual(post.result, {
		uri: "test-file",
		title: "Own title",
		description: "Own words",
		date: "2021-04-05",
		hidden: true,
		body: "One two.",
	});
});

test("a whole file with a mistake, or an old one, keeps the last good file", async () => {
	const { result: saved } = await saveTestPost("test-bad-file");
	const good = readTestFile("blogs/test-bad-file.mdx");
	const save = async (text: string, from = saved) => {
		const body = JSON.stringify({ text, saved: from });
		const { result } = await sendTestRequest(
			"/api/posts/test-bad-file",
			"PUT",
			body,
		);

		return result.message;
	};

	assert.deepEqual(
		[
			await save("Only words."),
			await save(good.replace(/ {4}description.*\n/, "")),
			await save(`${good}\n<oops`),
			await save(good, { ...saved, revision: "old" }),
		],
		[
			"the file must start with its metadata",
			"the metadata has a mistake: a title or a description is missing",
			"line 9: Unexpected end of file in name, expected a name character such as letters, digits, `$`, or `_`; whitespace before attributes; or the end of the tag",
			"the post changed on disk, reload the page to see it",
		],
	);
	assert.equal(readTestFile("blogs/test-bad-file.mdx"), good);
});

test("a post cannot leave the blogs folder", async () => {
	const post = await saveTestPost("..%2Fapp%2Froutes");

	assert.deepEqual(post, {
		status: 400,
		result: { message: "the URL can hold only a-z, 0-9 and single hyphens" },
	});
});

test("a paper is found by its DOI, laid out and saved once", async () => {
	await saveTestPost("test-papers");
	const add = (text: string) =>
		sendTestRequest("/api/papers/test-papers", "POST", text);

	const first = await add("10.1234/test");
	const second = await add("https://doi.org/10.1234/test");
	const unknown = await add("10.1234/none");

	assert.deepEqual(first.result, { key: "doe1999test" });
	assert.deepEqual(second.result, { key: "doe1999test" });
	assert.deepEqual(unknown.result, {
		message: "doi.org does not know this link.",
	});
	assert.equal(
		readTestFile("blogs/test-papers.bib"),
		`@article{doe1999test,
  title = {The Test Paper},
  author = {Doe, Jane},
  year = {1999},
  DOI = {10.1234/test}
}
`,
	);
});

test("a web page without a DOI becomes a reference", async () => {
	await saveTestPost("test-page");
	const url = "/api/papers/test-page";
	await sendTestRequest(url, "POST", "https://page.example/post");
	const gone = await sendTestRequest(url, "POST", "https://page.example/gone");

	assert.deepEqual(gone.result, {
		message: "page.example does not know this link.",
	});
	assert.match(
		readTestFile("blogs/test-page.bib"),
		/@misc\{roepage,\n {2}title = \{A Page & More\},\n {2}author = \{Ann Roe\},\n {2}url = \{https:\/\/page\.example\/post\}\n\}/,
	);
});

test("an edited reference shows on the post page", async () => {
	const { result: post } = await saveTestPost("test-fresh");
	const library = testFile("blogs/test-fresh.bib");
	writeFileSync(library, "@book{kept, title={First Title}}");
	await saveTestPost("test-fresh", { body: "See \\cite{kept}." }, post);
	const readTitles = async () => {
		await setTimeout(WATCH_MS);
		const page = await fetch(`${testUrl}/blog/test-fresh`);

		return (await page.text()).match(/(?:First|New) Title/)?.[0];
	};

	const before = await readTitles();
	writeFileSync(library, "@book{kept, title={New Title}}");
	const after = await readTitles();

	assert.deepEqual([before, after], ["First Title", "New Title"]);
});

test("the reference file refuses an edit that loses or breaks an entry", async () => {
	const { result: post } = await saveTestPost("test-citing");
	writeFileSync(testFile("blogs/test-citing.bib"), "@book{kept, title={Kept}}");
	await saveTestPost("test-citing", { body: "See \\cite{kept}." }, post);
	const readLibrary = async () => {
		const page = await fetch(`${testUrl}/references/test-citing`);
		const [, revision] =
			(await page.text()).match(/\\"revision\\",\\"([0-9a-f]{64})/) ?? [];

		return { bibtex: readTestFile("blogs/test-citing.bib"), revision };
	};
	const { bibtex, revision } = await readLibrary();
	const save = async (text: string, from = revision) => {
		const body = JSON.stringify({ bibtex: text, revision: from });
		const { result } = await sendTestRequest(
			"/api/library/test-citing",
			"PUT",
			body,
		);

		return result.message;
	};

	assert.deepEqual(
		[
			await save(bibtex, "old"),
			await save(`${bibtex}\n@book{broken, title={`),
			await save(`${bibtex}\n@book{kept, title={Twice}}`),
			await save(bibtex.replace("{kept,", "{lost,")),
		],
		[
			"the file changed on disk, reload the page to see it",
			'the entry "@book{broken, title={" has a mistake',
			'two entries have the key "kept"',
			'the post still cites "kept"',
		],
	);
	assert.equal(readTestFile("blogs/test-citing.bib"), bibtex);
});

test("every page of a post has the same links, with its own one marked", async () => {
	await saveTestPost("test-links");
	const urls = {
		refs: "/references/test-links",
		edit: "/editor/test-links",
		code: "/editor/test-links?code",
		view: "/blog/test-links",
	};
	const linksOn = async (url: string) => {
		const html = await (await fetch(`${testUrl}${url}`)).text();
		const links = [
			...html.matchAll(/<a href="([^"]+)"( aria-current="page")?[^>]*>(\w+)</g),
		];
		const marked = links
			.filter(([, , mark]) => mark)
			.map(([, , , name]) => name);
		const pages = links.filter(
			([, , , name]) => name === "blog" || name in urls,
		);

		return {
			marked,
			urls: Object.fromEntries(pages.map(([, to, , name]) => [name, to])),
		};
	};
	await setTimeout(WATCH_MS);

	const pages = { blog: urls.edit, ...urls };
	for (const [name, url] of Object.entries(urls)) {
		const marked = name === "refs" ? ["refs"] : ["blog", name];
		assert.deepEqual(await linksOn(url), { marked, urls: pages });
	}
});

test("the old address of a moved post leads to the new one", async () => {
	const { result: saved } = await saveTestPost("test-old-address");
	await saveTestPost("test-new-address", {}, saved);

	const response = await fetch(`${testUrl}/blog/test-old-address`, {
		redirect: "manual",
	});

	assert.equal(response.headers.get("location"), "/blog/test-new-address");
});

test("the header changes only its own values in the file", () => {
	const file = `export const metadata = {
    title: "It's \\"old\\"", // mine
    description: 'Old', mood: "calm",
    date: new Date("2021-04-05")
}

title: 'x', hidden: true,
`;

	const changed = withMetadata(file, {
		title: "Bob's \\ new",
		description: "New",
		date: "2024-05-06",
		hidden: true,
	});

	assert.equal(
		changed,
		`export const metadata = {
    title: 'Bob\\'s \\\\ new', // mine
    description: 'New', mood: "calm",
    date: new Date(Date.UTC(2024, 4, 6)),
    hidden: true,
}

title: 'x', hidden: true,
`,
	);
	assert.equal(titleIn(changed), "Bob's \\ new");
	assert.equal(
		withMetadata(changed, { hidden: false }),
		changed.replace("    hidden: true,\n}", "}"),
	);
});

test("bold keeps the lines around the selected lines", async () => {
	type Emphasis = typeof import("../app/routes/editor/emphasis.ts");
	const { toggleStars } = await importTestModule<Emphasis>("emphasis.ts");
	const doc = "First.\n\nSecond line.\n\n- third\n\nLast.";
	const selection = {
		anchor: doc.indexOf("Second"),
		head: doc.indexOf("Last"),
	};
	const state = EditorState.create({ doc, selection, extensions: markdown() });

	let changed = state;
	toggleStars(2)({
		state,
		dispatch: (transaction) => {
			changed = transaction.state;
		},
	});

	assert.equal(
		changed.doc.toString(),
		"First.\n\n**Second line.**\n\n- **third**\n\nLast.",
	);
});

test("only citations that the post page shows get a number", async () => {
	type Citing = typeof import("../app/routes/editor/citing.ts");
	type Syntax = typeof import("../app/routes/editor/markdownSyntax.ts");
	const { citedKeys } = await importTestModule<Citing>("citing.ts");
	const { mdxSyntax } = await importTestModule<Syntax>("markdownSyntax.ts");
	const doc = [
		'export const note = "\\\\cite{exported}";',
		"{/* \\cite{commented} */} `\\cite{code}` $\\cite{math}$",
		'<Box label="\\cite{attribute}">Words \\cite{second, first}.</Box>',
		"End \\cite{first} \\cite{third}.",
	].join("\n\n");

	const extensions = markdown({ extensions: mdxSyntax });
	const state = EditorState.create({ doc, extensions });

	assert.deepEqual(citedKeys(state), ["second", "first", "third"]);
});

test("the editor suggests a component's props, its classes and its imports", async () => {
	const { tell, ask, close } = await openTestLanguageClient();
	const textDocument = { uri: "/app/components/blog/testChart/other.tsx" };
	const lines = [
		'import Chart from ".";',
		"const a = <Chart si />;",
		'const b = <p className="p-2 bg-sbl" />;',
		"const c = useSta",
	];
	const suggestionsAt = async (id: number, line: number, after: string) => {
		const character = lines[line].indexOf(after) + after.length;
		const position = { line, character };
		const { items } = await ask(id, "textDocument/completion", {
			textDocument,
			position,
		});
		return items;
	};

	tell(undefined, "textDocument/didOpen", {
		textDocument: { ...textDocument, text: "", version: 0 },
	});
	tell(undefined, "textDocument/didChange", {
		textDocument: { ...textDocument, version: 1 },
		contentChanges: [{ text: lines.join("\n") }],
	});
	const [prop] = await suggestionsAt(1, 1, "si");
	const classNames = await suggestionsAt(2, 2, "bg-sbl");
	const [hook] = await suggestionsAt(3, 3, "useSta");
	const [closest] = await suggestionsAt(4, 2, "p-2 b");
	const { additionalTextEdits } = await ask(5, "completionItem/resolve", hook);
	close();

	assert.equal(prop.label, "size?");
	assert.equal(classNames[0].label, "bg-sblue");
	assert.match(closest.label, /^b/);
	assert.ok(
		classNames.every(({ label }: { label: string }) =>
			/b.*g.*-.*s.*b.*l/.test(label),
		),
	);
	assert.match(
		additionalTextEdits[0].newText,
		/import \{ useState \} from "react"/,
	);
});

test("the editor names files, shows problems and fixes, renames and formats code", async () => {
	writeFileSync(testFile("public/images/test-photo.png"), "pixels");
	const { tell, ask, problems, close } = await openTestLanguageClient();
	const textDocument = { uri: "/app/components/blog/testChart/tidy.tsx" };
	const lines = [
		'import { useMemo } from "react";',
		'import Chart from ".";',
		"const own = [1,2];",
		'const a = <img src="/images/test-p" alt="" />;',
		'const b = <img src="/images/none.png" />;',
		'const c = <p className="bg-sblue">{own}{useState(1)}</p>;',
		"const d = <Chart size={1} />;",
	];
	const at = (line: number, after: string) => ({
		textDocument,
		position: { line, character: lines[line].indexOf(after) + after.length },
	});
	tell(undefined, "textDocument/didOpen", {
		textDocument: { ...textDocument, text: lines.join("\n"), version: 0 },
	});
	while (problems.size < 5) await setTimeout(WATCH_MS);

	const files = await ask(1, "textDocument/completion", at(3, "test-p"));
	const { position } = at(5, "useSt");
	const fixes = await ask(2, "textDocument/codeAction", {
		textDocument,
		range: { start: position, end: position },
		context: { diagnostics: [] },
	});
	const renamed = await ask(3, "textDocument/rename", {
		...at(2, "ow"),
		newName: "other",
	});
	const shared = await ask(4, "textDocument/rename", {
		...at(6, "si"),
		newName: "other",
	});
	const colors = await ask(5, "textDocument/documentColor", { textDocument });
	const edits = await ask(6, "textDocument/formatting", {
		textDocument,
		options: { tabSize: 4, insertSpaces: false },
	});
	close();

	assert.deepEqual(
		files.items.map(({ label }: { label: string }) => label),
		["test-photo.png"],
	);
	assert.ok(problems.has("there is no file public/images/none.png"));
	assert.ok([...problems].some((text) => text.includes("alternative")));
	assert.equal(fixes[0].title, 'Update import from "react"');
	assert.equal(renamed.changes[textDocument.uri].length, 2);
	assert.equal(shared, "other files use this name too");
	assert.equal(colors.length, 1);
	assert.equal(edits[0].newText, "1, 2");
});

test("console code keeps the site's own colours, in the editor and on the page", async () => {
	const { result } = await sendTestRequest(
		"/api/highlight",
		"POST",
		JSON.stringify({ language: "console", code: "$ sudo ls" }),
	);
	await saveTestPost("test-console", {
		body: "```console\n$ sudo ls\n```",
	});
	await setTimeout(WATCH_MS);
	const page = await fetch(`${testUrl}/blog/test-console`);

	assert.deepEqual(result[2], {
		from: 2,
		to: 6,
		color: "var(--color-sred)",
	});
	assert.match(await page.text(), /color:var\(--color-sred\)"> ?sudo</);
});

test("a component is made and saved, and broken or old code is refused", async () => {
	const url = "/api/components/testMade";
	const path = "app/components/blog/testMade/index.tsx";
	const save = (code: string, revision: string) =>
		sendTestRequest(url, "PUT", JSON.stringify({ code, revision }));
	const good = "export default () => <p>good</p>;\n";

	const { result: made } = await sendTestRequest(url, "POST");
	const again = await sendTestRequest(url, "POST");
	const { result: saved } = await save(good, made.revision);
	const broken = await save(
		"const a = 1;\nexport default <p>;",
		saved.revision,
	);
	const unexported = await save("const a = 1;", saved.revision);
	const old = await save("export default () => null;", made.revision);

	assert.match(made.code, /^export default function TestMade\(/m);
	assert.equal(again.status, 409);
	assert.equal(broken.status, 409);
	assert.match(broken.result.message, /^line 2: /);
	assert.deepEqual(unexported.result, {
		message: "the component needs an export default",
	});
	assert.deepEqual(old.result, {
		message: "the file changed on disk, close the code and open it again",
	});
	assert.equal(readTestFile(path), good);
});

test("a component cannot leave its folder", async () => {
	const component = await sendTestRequest(
		"/api/components/..%2F..%2Fx",
		"POST",
	);

	assert.deepEqual(component, {
		status: 400,
		result: { message: "a component name can hold only letters and numbers" },
	});
});

test("a new image does not replace an image with the same name", async () => {
	writeFileSync(testFile("public/images/test-photo.png"), "live");
	const addTestImage = (pixels: string) => {
		const form = new FormData();
		form.set("image", new File([pixels], "test photo.png"));

		return sendTestRequest("/images", "POST", form);
	};

	const images = await Promise.all(
		Array.from({ length: 8 }, (_, index) => addTestImage(`image ${index}`)),
	);

	const urls = images.map(({ result }) => result.url);
	assert.equal(urls.includes("/images/test-photo.png"), false);
	assert.equal(new Set(urls).size, 8);
});

test("the spell check finds wrong words and learns new ones", async () => {
	const text = "🚀 A definately good homelab, in colour.";
	const from = text.indexOf("definately");
	const mistake = { from, to: from + "definately".length };
	const checkTestText = () => sendTestRequest("/api/spelling", "POST", text);

	const { result: first } = await checkTestText();
	const broken = await sendTestRequest("/api/spelling", "PUT", "two\nwords");
	await sendTestRequest("/api/spelling", "PUT", "zebra");
	await sendTestRequest("/api/spelling", "PUT", "homelab");
	await sendTestRequest("/api/spelling", "PUT", "homelab");
	const { result: second } = await checkTestText();

	assert.equal(first.length, 2);
	assert.partialDeepStrictEqual(first[0], mistake);
	assert.equal(first[0].suggestions[0], "definitely");
	assert.deepEqual(broken, {
		status: 400,
		result: { message: "that is not a word" },
	});
	assert.deepEqual(second, [first[0]]);
	assert.equal(readTestFile("blogs/words.txt"), "homelab\nzebra\n");
});

test("another website cannot save a post, an image, a paper, a component or a word", async () => {
	const form = new FormData();
	form.set("image", new File(["pixels"], "test-foreign.png"));
	const headers = { Origin: "https://other.example" };
	const sendForeign = async (path: string, method: string, body: BodyInit) => {
		const response = await fetch(`${testUrl}${path}`, {
			method,
			headers,
			body,
		});

		return response.json();
	};

	const answers = await Promise.all([
		sendForeign(
			"/api/posts/test-foreign",
			"PUT",
			JSON.stringify({ post: testPost(), saved: null }),
		),
		sendForeign("/images", "POST", form),
		sendForeign("/api/papers/test-suggested", "POST", "10.1234/test"),
		sendForeign("/api/components/testForeign", "POST", ""),
		sendForeign("/api/spelling", "PUT", "foreignword"),
	]);

	const refusal = { message: "Another website cannot use the editor." };
	assert.deepEqual(answers, [refusal, refusal, refusal, refusal, refusal]);
	assert.equal(existsSync(testFile("blogs/test-foreign.mdx")), false);
	assert.equal(existsSync(testFile("public/images/test-foreign.png")), false);
	assert.equal(existsSync(testFile("app/components/blog/testForeign")), false);
});

test("the editor suggests this site's posts, images and math commands", async () => {
	writeFileSync(testFile("public/images/test-suggested.png"), "pixels");

	const references = await sendTestRequest("/api/references/", "GET");
	const syntax = await sendTestRequest("/api/syntax", "GET");

	const { posts, images } = references.result;
	const { commands, environments, languages } = syntax.result;
	assert.deepEqual(
		posts.find(({ url }: { url: string }) => url.endsWith("test-suggested")),
		{ url: "/blog/test-suggested", title: "Suggested post" },
	);
	assert.ok(images.includes("/images/test-suggested.png"));
	assert.deepEqual(
		commands.find(({ name }: { name: string }) => name === "alpha"),
		{ name: "alpha", symbol: "\u03b1" },
	);
	assert.ok(environments.includes("aligned"));
	assert.deepEqual(languages[0], { label: "console", detail: "Terminal" });
});

test("the browser never stores a page, so back shows the saved text", async () => {
	const pages = await Promise.all(
		["/blogs", "/editor"].map((path) => fetch(`${testUrl}${path}`)),
	);

	assert.deepEqual(
		pages.map(({ headers }) => headers.get("cache-control")),
		["no-store", "no-store"],
	);
});
