import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	cpSync,
	globSync,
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

const TEST_POST = `export const metadata = {
	title: "Test post",
	description: "A test post.",
	date: new Date(Date.UTC(2099, 0, 1)),
}

# 1 Using \`softmax\` here

A note.[^1] A [file](/robots.txt) and a [site](https://example.com).

\`\`\`console copyable
$ sudo nix-channel --add "x"
done
\`\`\`

\`\`\`text copyable
first
second
\`\`\`

\`\`\`text
not copyable
\`\`\`

<TestChart size={3} />

Second \\cite{doe} and both \\cite{roe, doe}.

![A graph](/images/graph.png "The *caption*")

[^1]: The footnote.
`;

const TEST_LIBRARY = `
@article{roe, title={Roe Paper}, author={Roe, Richard}, year={2001}, journal={Tests}}

@phdthesis{doe, title={Doe Paper}, author={Doe, Jane}, year={1999}, school={Bath}}
`;

const HIDDEN_TEST_POST = `export const metadata = {
	title: "Hidden title",
	description: "Hidden description.",
	date: new Date(Date.UTC(2099, 0, 2)),
	hidden: true,
}

Hidden words.
`;

const OTHER_TEST_POST = `export const metadata = {
	title: "Other post",
	description: "Another test post.",
	date: new Date(Date.UTC(2020, 0, 1)),
}

Words \\cite{doe}.
`;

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

let testSite: string;

const readTestPage = (path: string) =>
	readFileSync(join(testSite, "build/client", path, "index.html"), "utf8");

const testLinkTags = (html: string) =>
	[...html.matchAll(/<a [^>]*>/g)].map(([tag]) => tag);

const addTestComponent = (folder: string, text: string) => {
	mkdirSync(join(testSite, folder), { recursive: true });
	writeFileSync(
		join(testSite, folder, "index.tsx"),
		`export default ({ size }) => <p>${text} {size}</p>;`,
	);
};

before(() => {
	testSite = mkdtempSync(join(tmpdir(), "blogs-test-"));

	for (const file of SITE_FILES) {
		cpSync(file, join(testSite, file), { recursive: true });
	}
	symlinkSync(resolve("node_modules"), join(testSite, "node_modules"));
	writeFileSync(join(testSite, "blogs/test-post.mdx"), TEST_POST);
	writeFileSync(join(testSite, "blogs/test-secret.mdx"), HIDDEN_TEST_POST);
	addTestComponent("app/components/blog/testChart", "published chart");
	writeFileSync(join(testSite, "blogs/test-post.bib"), TEST_LIBRARY);
	writeFileSync(join(testSite, "blogs/test-other.mdx"), OTHER_TEST_POST);
	writeFileSync(
		join(testSite, "blogs/test-other.bib"),
		"@book{doe, title={Other Paper}, author={Poe, Pat}, year={2005}}",
	);

	execFileSync("node_modules/.bin/react-router", ["build"], { cwd: testSite });
});

after(() => rmSync(testSite, { recursive: true }));

test("a new post file is listed first when it is the newest", () => {
	const blogLinks = testLinkTags(readTestPage("blogs")).filter((tag) =>
		tag.includes('href="/blog/'),
	);

	assert.match(blogLinks[0], /href="\/blog\/test-post"/);
});

test("a post has its own title and description, once each", () => {
	const html = readTestPage("blog/test-post");

	assert.deepEqual(html.match(/<title>.*?<\/title>/g), [
		"<title>Test post | subeen regmi</title>",
	]);
	assert.deepEqual(html.match(/<meta name="description"[^>]*>/g), [
		'<meta name="description" content="A test post."/>',
	]);
});

test("a heading with inline code keeps its number, text and link button", () => {
	const html = readTestPage("blog/test-post");

	assert.match(html, /<section id="usingsoftmaxhere"/);
	assert.match(
		html,
		/<h1 [^>]*><button [^>]*title="copy link to this section"[^>]*><span aria-hidden="true"[^>]*><span [^>]*>#<\/span><span [^>]*>1<\/span><\/span><span class="lg:sr-only">1<!-- --> <\/span>Using <code>softmax<\/code> here<\/button><\/h1>/,
	);
});

test("a footnote links to its note and back in the same tab", () => {
	const html = readTestPage("blog/test-post");
	const links = testLinkTags(html);
	const reference = links.find((tag) => tag.includes("#user-content-fn-1"));
	const backLink = links.find((tag) => tag.includes("#user-content-fnref-1"));

	assert.match(reference ?? "", /id="user-content-fnref-1".*target="_self"/);
	assert.match(backLink ?? "", /target="_self"/);
	assert.match(reference ?? "", /aria-describedby="footnote-label"/);
	assert.match(html, /<h2 id="footnote-label"/);
});

test("a terminal block tells the command, its options and output apart", () => {
	const html = readTestPage("blog/test-post");
	const colors = [...html.matchAll(/style="color:var\((.*?)\)">([^<]*)</g)].map(
		([, color, text]) => [text.trim(), color],
	);

	assert.deepEqual(colors, [
		["$", "--color-ink-muted"],
		["sudo", "--color-sred"],
		["nix-channel", "--color-sblue"],
		["--add", "--color-spurple"],
		["&quot;x&quot;", "--color-sgreen"],
		["done", "--color-ink-soft"],
	]);
});

test("only a copyable block has a copy button, and commands copy alone", () => {
	const html = readTestPage("blog/test-post");
	const copyTexts = [...html.matchAll(/data-copy="([^"]*)"/g)].map(
		([, text]) => text,
	);

	assert.deepEqual(copyTexts, [
		"sudo nix-channel --add &quot;x&quot;",
		"first\nsecond",
	]);
	assert.equal(html.match(/aria-label="copy code"/g)?.length, 2);
});

test("a post links to its own file on github, and the list does not", () => {
	const sourceUrl =
		'href="https://github.com/subeenregmi/subeenregmi.com/blob/main/blogs/';
	const isSource = (tag: string) => tag.includes(sourceUrl);

	const postLinks = testLinkTags(readTestPage("blog/test-post"));
	const listLinks = testLinkTags(readTestPage("blogs"));

	assert.equal(postLinks.filter(isSource).length, 1);
	assert.match(postLinks.find(isSource) ?? "", /blogs\/test-post\.mdx"/);
	assert.equal(listLinks.filter(isSource).length, 0);
});

test("a link to a file or another site opens a new tab", () => {
	const links = testLinkTags(readTestPage("blog/test-post"));
	const file = links.find((tag) => tag.includes('href="/robots.txt"'));
	const site = links.find((tag) => tag.includes('href="https://example.com"'));

	assert.match(file ?? "", /target="_blank"/);
	assert.match(site ?? "", /target="_blank"/);
});

test("a post shows its component", () => {
	const html = readTestPage("blog/test-post");

	assert.match(html, /<p>published chart <!-- -->3<\/p>/);
});

test("citations are numbered by first use and listed under a line", () => {
	const html = readTestPage("blog/test-post");
	const marks = [...html.matchAll(/<cite>(.*?)<\/cite>/g)].map(([, mark]) =>
		mark.replaceAll(/<[^>]*>/g, ""),
	);
	const [list = ""] =
		html.match(/<hr [^>]*\/>\s*<ol [^>]*references".*?<\/ol>/s) ?? [];
	const entries = [
		...list.matchAll(/<li [^>]*id="(reference-\d)"[^>]*>(.*?)<\/li>/gs),
	].map(([, id, entry]) => [id, entry.replaceAll(/<[^>]*>/g, "")]);

	assert.deepEqual(marks, ["[1]", "[1][2]"]);
	assert.match(html, /Second<cite>.* and both<cite>/);
	assert.deepEqual(entries, [
		["reference-1", "J. Doe, Doe Paper, PhD thesis, Bath, 1999."],
		["reference-2", "R. Roe, Roe Paper, Tests, 2001."],
	]);
});

test("two posts can use the same key for their own papers", () => {
	const html = readTestPage("blog/test-other").replaceAll(/<[^>]*>/g, "");

	assert.match(html, /P\. Poe, Other Paper, 2005\./);
	assert.doesNotMatch(html, /Doe Paper/);
});

test("an image with a title shows it as a caption", () => {
	const html = readTestPage("blog/test-post");

	assert.match(
		html,
		/<figure class="picture"><img alt="A graph"[^>]*src="\/images\/graph\.png"[^>]*\/><figcaption>The <em>caption<\/em><\/figcaption><\/figure>/,
	);
});

test("a hidden post is nowhere in the built site", () => {
	const files = globSync("build/**/*", { cwd: testSite, withFileTypes: true })
		.filter((file) => file.isFile())
		.map(({ parentPath, name }) => join(parentPath, name));
	const leaks = files.filter((path) =>
		/hidden (title|description|words)|test-secret/i.test(
			path + readFileSync(path, "utf8"),
		),
	);

	assert.ok(files.length > 0);
	assert.deepEqual(leaks, []);
});

test("only the public site counts visits", () => {
	assert.match(
		readTestPage("blogs"),
		/<script [^>]*data-domains="subeenregmi\.com,www\.subeenregmi\.com"/,
	);
});

test("the built site has no editor", async () => {
	const { routes } = await import(join(testSite, "build/server/index.js"));
	const readBuild = (type: string) =>
		globSync(join(testSite, `build/**/*.${type}`))
			.map((path) => readFileSync(path, "utf8"))
			.join("");
	const scripts = readBuild("js");
	const styles = readBuild("css");

	assert.deepEqual(Object.keys(routes).sort(), [
		"index",
		"root",
		"routes/blog/blog",
		"routes/blogs/blogs",
		"routes/whoami/whoami",
	]);
	assert.equal(
		scripts.match(/new post|\/editor\/|hide this post|language-server/),
		null,
	);
	assert.doesNotMatch(styles, /field-sizing/);
	assert.match(scripts, /published chart/);
});
