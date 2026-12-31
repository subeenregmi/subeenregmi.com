import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
	cpSync,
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

[^1]: The footnote.
`;

const SITE_FILES = [
	"app",
	"blogs",
	"highlighting.ts",
	"package.json",
	"react-router.config.ts",
	"tsconfig.json",
	"vite.config.ts",
];

let testSite: string;

const readTestPage = (path: string) =>
	readFileSync(join(testSite, "build/client", path, "index.html"), "utf8");

const testLinkTags = (html: string) =>
	[...html.matchAll(/<a [^>]*>/g)].map(([tag]) => tag);

before(() => {
	testSite = mkdtempSync(join(tmpdir(), "blogs-test-"));

	for (const file of SITE_FILES) {
		cpSync(file, join(testSite, file), { recursive: true });
	}
	symlinkSync(resolve("node_modules"), join(testSite, "node_modules"));
	writeFileSync(join(testSite, "blogs/test-post.mdx"), TEST_POST);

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
