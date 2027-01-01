import { createHash } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createProcessor } from "@mdx-js/mdx";
import {
	libraryOf,
	type Paper,
	parsePapers,
	readPapers,
} from "../../../citations.ts";
import { mdxOptions } from "../../../mdxOptions.ts";
import { doiOf, isPaper } from "./paperSource.ts";
import { postPath, refusal } from "./posts.server.ts";
import { slugOf } from "./slug.ts";

const CITATION_PATTERN = /\\cite\{([^}\n]*)\}/g;
const CLUTTER_PATTERN = /^ {2}(?:abstract|copyright|issn|keywords|month) = /i;
const SHORT_WORD_PATTERN = /^(?:a|an|the|on|of|in|for|to)$/;

function newKey({ authors, title, year }: Paper, taken: Set<string>) {
	const family = slugOf(authors.split(/,| et al/)[0])
		.split("-")
		.at(-1);
	const word = slugOf(title)
		.split("-")
		.find((part) => !SHORT_WORD_PATTERN.test(part));
	const key = `${family || "paper"}${year ?? ""}${word ?? ""}`;

	let unique = key;
	for (let copy = 2; taken.has(unique); copy++) unique = `${key}v${copy}`;
	return unique;
}

const ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&#39;": "'",
	"&#x27;": "'",
	"&quot;": '"',
};

const plain = (html: string) =>
	html
		.replaceAll(/&(?:amp|#39|#x27|quot);/g, (entity) => ENTITIES[entity])
		.replaceAll(/[{}\s]+/g, " ")
		.trim();

function metaOf(html: string, names: string[]) {
	const tags = html.match(/<meta\s[^>]*>/gi) ?? [];

	return tags
		.filter((tag) => {
			const name = tag.match(/(?:name|property)=["']([^"']+)/i)?.[1];

			return name && names.includes(name.toLowerCase());
		})
		.map((tag) => plain(tag.match(/content=(["'])(.*?)\1/is)?.[2] ?? ""))
		.filter((content) => content !== "");
}

async function fetchOrFail(url: string, accept: string) {
	const { host } = new URL(url);
	const response = await fetch(url, { headers: { Accept: accept } }).catch(
		() => null,
	);
	if (!response) throw refusal(`Cannot reach ${host}.`, 502);

	if (!response.ok) throw refusal(`${host} does not know this link.`, 404);

	return (await response.text()).trim();
}

async function fetchByDoi(doi: string) {
	const url = `https://doi.org/${doi}`;
	const bibtex = await fetchOrFail(url, "application/x-bibtex");
	if (bibtex.startsWith("@")) return bibtex;

	throw refusal("doi.org does not know this link.", 404);
}

async function fetchPage(url: string) {
	const html = await fetchOrFail(url, "text/html");

	const [doi] = metaOf(html, ["citation_doi", "dc.identifier"]);
	const knownDoi = doi && doiOf(doi);
	if (knownDoi) return fetchByDoi(knownDoi);

	const [title = plain(html.match(/<title[^>]*>(.*?)<\/title>/is)?.[1] ?? "")] =
		metaOf(html, ["citation_title", "og:title"]);
	if (title === "") throw refusal("This page has no title.", 404);

	const authors = metaOf(html, ["citation_author", "author"]);
	const [published = ""] = metaOf(html, [
		"citation_publication_date",
		"article:published_time",
	]);
	const year = published.match(/\d{4}/)?.[0];

	const fields = [
		`title={${title}}`,
		authors.length > 0 && `author={${authors.join(" and ")}}`,
		year && `year={${year}}`,
		`url={${url}}`,
	];
	return `@misc{page, ${fields.filter(Boolean).join(", ")}}`;
}

function fetchBibtex(entry: string) {
	if (entry.startsWith("@")) return entry;

	const doi = doiOf(entry);
	return doi ? fetchByDoi(doi) : fetchPage(entry);
}

function neatEntry(bibtex: string) {
	let depth = 0;
	const lines = bibtex
		.trim()
		.replaceAll(/\s+/g, " ")
		.replaceAll(/[{},] */g, (mark) => {
			if (mark[0] === "{") depth++;
			if (mark[0] === "}") depth--;

			return mark[0] === "," && depth === 1 ? ",\n  " : mark;
		})
		.replace(/,?\s*\}$/, "\n}");

	return lines.replaceAll(/^( {2}[\w-]+)\s*=\s*/gm, "$1 = ");
}

const withoutClutter = (entry: string) =>
	entry
		.split("\n")
		.filter((line) => !CLUTTER_PATTERN.test(line))
		.join("\n")
		.replace(/,\n\}$/, "\n}");

export async function findPaper(uri: string, text: string) {
	if (!isPaper(text)) {
		throw refusal("Paste a link, a DOI or a BibTeX entry.", 400);
	}

	const bibtex = await fetchBibtex(text);
	const papers = readPapers(postPath(uri));
	const [paper] = parsePapers(bibtex);

	const saved = papers.find(({ url, title }) =>
		url && paper.url ? url === paper.url : title === paper.title,
	);
	if (saved) return { key: saved.key, entry: null };

	const key = newKey(paper, new Set(papers.map((known) => known.key)));
	const entry = bibtex.replace(/^@(\w+)\s*\{[^,]*,/, `@$1{${key},`);
	const isOwnEntry = text.startsWith("@");
	const neat = neatEntry(entry);
	return { key, entry: isOwnEntry ? neat : withoutClutter(neat) };
}

export async function savePaper(uri: string, text: string) {
	const { key, entry } = await findPaper(uri, text);
	if (entry === null) return key;

	const { bibtex } = readLibrary(uri);
	const library = bibtex.trim() === "" ? "" : `${bibtex.trim()}\n\n`;
	writeFileSync(libraryOf(postPath(uri)), `${library}${entry}\n`);

	return key;
}

const revisionOf = (text: string) =>
	createHash("sha256").update(text).digest("hex");

const citationProcessor = createProcessor({
	remarkPlugins: mdxOptions.remarkPlugins,
});

export async function citedKeysIn(uri: string) {
	const path = postPath(uri);
	const value = readFileSync(path, "utf8");

	try {
		const { data } = await citationProcessor.process({ path, value });
		return data.citedKeys as string[];
	} catch {
		return null;
	}
}

export function readLibrary(uri: string) {
	const post = postPath(uri);
	if (!existsSync(post)) throw refusal("there is no post with this URL", 404);

	const path = libraryOf(post);
	const bibtex = existsSync(path) ? readFileSync(path, "utf8") : "";

	return { bibtex, revision: revisionOf(bibtex) };
}

function keysOrFail(bibtex: string) {
	const entries = bibtex
		.split(/^(?=@)/m)
		.filter((part) => part.startsWith("@"));

	const keys = entries.map((entry) => {
		try {
			return parsePapers(entry)[0].key;
		} catch {
			const [start] = entry.split("\n");
			throw refusal(`the entry "${start}" has a mistake`);
		}
	});

	const repeated = keys.find((key, index) => keys.indexOf(key) !== index);
	if (repeated) throw refusal(`two entries have the key "${repeated}"`);

	return keys;
}

export function saveLibrary(uri: string, bibtex: string, revision: string) {
	if (readLibrary(uri).revision !== revision) {
		throw refusal("the file changed on disk, reload the page to see it");
	}

	const keys = keysOrFail(bibtex);
	const post = postPath(uri);
	const citations = readFileSync(post, "utf8").matchAll(CITATION_PATTERN);
	const cited = [...citations].flatMap(([, list]) => list.split(","));
	const missing = cited.find((key) => !keys.includes(key.trim()));
	if (missing) throw refusal(`the post still cites "${missing.trim()}"`);

	if (bibtex.trim() === "") rmSync(libraryOf(post), { force: true });
	else writeFileSync(libraryOf(post), bibtex);

	return { revision: revisionOf(bibtex) };
}
