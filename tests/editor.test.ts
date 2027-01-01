import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import {
	appendFileSync,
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
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout } from "node:timers/promises";

const SITE_FILES = [
	"app",
	"blogs",
	"citations.ts",
	"figures.ts",
	"highlighting.ts",
	"mdxOptions.ts",
	"package.json",
	"react-router.config.ts",
	"tsconfig.json",
	"vite.config.ts",
];

const WATCH_MS = 400;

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

before(async () => {
	testSite = mkdtempSync(join(tmpdir(), "editor-test-"));

	for (const file of SITE_FILES) {
		cpSync(file, testFile(file), { recursive: true });
	}
	mkdirSync(testFile("public/images"), { recursive: true });
	symlinkSync(resolve("node_modules"), testFile("node_modules"));
	writeFileSync(testFile("blogs/test-suggested.mdx"), SUGGESTED_TEST_POST);
	appendFileSync(
		testFile("blogs/references.bib"),
		"\n@book{kept, title={Kept}}\n",
	);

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

	const moved = await saveTestPost("test-taken", {}, other.result);

	assert.deepEqual(moved, {
		status: 409,
		result: { message: "another post already uses this URL" },
	});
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

	const client = await fetch(`${testUrl}/@vite/client`);
	const [, token] = (await client.text()).match(/wsToken = "(.*?)"/) ?? [];
	const socket = new WebSocket(`${testUrl}?token=${token}`, "vite-hmr");
	const messages: string[] = [];
	socket.addEventListener("message", ({ data }) => {
		messages.push(JSON.parse(data).type);
	});
	await once(socket, "open");
	await saveTestPost("test-again", { body: "more" }, saved);
	await setTimeout(WATCH_MS);
	socket.close();

	assert.deepEqual([...new Set(messages)], ["connected", "custom", "update"]);
});

test("a changed URL moves the file", async () => {
	const { result: saved } = await saveTestPost("test-before");

	await saveTestPost("test-after", {}, saved);

	assert.equal(existsSync(testFile("blogs/test-before.mdx")), false);
	assert.match(readTestFile("blogs/test-after.mdx"), /\n\ntext\n$/);
});

test("a post cannot leave the blogs folder", async () => {
	const post = await saveTestPost("..%2Fapp%2Froutes");

	assert.deepEqual(post, {
		status: 400,
		result: { message: "the URL can hold only a-z, 0-9 and single hyphens" },
	});
});

test("a paper is found by its DOI, laid out and saved once", async () => {
	const add = (text: string) => sendTestRequest("/api/papers", "POST", text);

	const first = await add("10.1234/test");
	const second = await add("https://doi.org/10.1234/test");
	const unknown = await add("10.1234/none");

	assert.deepEqual(first.result, { key: "doe1999test" });
	assert.deepEqual(second.result, { key: "doe1999test" });
	assert.deepEqual(unknown.result, {
		message: "doi.org does not know this link.",
	});
	assert.deepEqual(
		readTestFile("blogs/references.bib").match(/@article\{doe1999.*?\n\}/gs),
		[
			`@article{doe1999test,
  title = {The Test Paper},
  author = {Doe, Jane},
  year = {1999},
  DOI = {10.1234/test}
}`,
		],
	);
});

test("a web page without a DOI becomes a reference", async () => {
	await sendTestRequest("/api/papers", "POST", "https://page.example/post");
	const gone = await sendTestRequest(
		"/api/papers",
		"POST",
		"https://page.example/gone",
	);

	assert.deepEqual(gone.result, {
		message: "page.example does not know this link.",
	});
	assert.match(
		readTestFile("blogs/references.bib"),
		/@misc\{roepage,\n {2}title = \{A Page & More\},\n {2}author = \{Ann Roe\},\n {2}url = \{https:\/\/page\.example\/post\}\n\}/,
	);
});

test("the reference file refuses an edit that loses or breaks an entry", async () => {
	await saveTestPost("test-citing", { body: "See \\cite{kept}." });
	const readLibrary = async () => {
		const page = await fetch(`${testUrl}/references`);
		const [, revision] =
			(await page.text()).match(/\\"revision\\",\\"([0-9a-f]{64})/) ?? [];

		return { bibtex: readTestFile("blogs/references.bib"), revision };
	};
	const { bibtex, revision } = await readLibrary();
	const save = async (text: string, from = revision) => {
		const body = JSON.stringify({ bibtex: text, revision: from });
		const { result } = await sendTestRequest("/api/library", "PUT", body);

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
			'test-citing.mdx still cites "kept"',
		],
	);
	assert.equal(readTestFile("blogs/references.bib"), bibtex);
});

test("the reference page leads back to the post it was opened from", async () => {
	await saveTestPost("test-back", { body: "text" });

	const editor = await fetch(`${testUrl}/editor/test-back`);
	const [, url] =
		(await editor.text()).match(/href="(\/references[^"]*)"/) ?? [];
	const references = await fetch(`${testUrl}${url}`);

	assert.match(await references.text(), /href="\/editor\/test-back"/);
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

test("another website cannot save a post, an image or a paper", async () => {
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
		sendForeign("/api/papers", "POST", "10.1234/test"),
	]);

	const refusal = { message: "Another website cannot use the editor." };
	assert.deepEqual(answers, [refusal, refusal, refusal]);
	assert.equal(existsSync(testFile("blogs/test-foreign.mdx")), false);
	assert.equal(existsSync(testFile("public/images/test-foreign.png")), false);
});

test("the editor suggests this site's posts, images and math commands", async () => {
	writeFileSync(testFile("public/images/test-suggested.png"), "pixels");

	const references = await sendTestRequest("/api/references", "GET");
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
