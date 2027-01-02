import { existsSync, readFileSync } from "node:fs";
import { type CslItem, plugins } from "@citation-js/core";
import "@citation-js/plugin-bibtex";
import type { Node, PhrasingContent, Root } from "mdast";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

const COMMAND_PATTERN = /\\(no)?cite$/;
const MAX_AUTHORS = 3;
const KINDS: Record<string, string> = {
	dataset: "Dataset",
	manuscript: "Unpublished",
	mathesis: "Master's thesis",
	patent: "Patent",
	phdthesis: "PhD thesis",
	report: "Report",
	software: "Software",
	standard: "Standard",
	techreport: "Technical report",
	thesis: "Thesis",
};

export interface Paper {
	key: string;
	authors: string;
	title: string;
	kind?: string;
	venue?: string;
	year?: number;
	url?: string;
}

function toPaper({
	id,
	title = id,
	author = [],
	issued,
	...item
}: CslItem): Paper {
	const names = author.map(({ given = "", family = "", ...name }) => {
		const initials = given.replaceAll(/(\p{L})[^\s-]*/gu, "$1.");

		return [initials, name["non-dropping-particle"], family]
			.filter(Boolean)
			.join(" ");
	});
	const authors =
		names.length > MAX_AUTHORS ? `${names[0]} et al.` : names.join(", ");

	const isPreprint = item.URL?.includes("arxiv.org");
	const url =
		item.DOI && !isPreprint ? `https://doi.org/${item.DOI}` : item.URL;
	const host = url && new URL(url).hostname.replace("www.", "");
	const place = item["container-title"] ?? item.publisher;

	const { genre = item.type, type, number, version } = item;
	const kind = KINDS[genre] ?? (KINDS[type] && genre);

	return {
		key: id,
		authors,
		title,
		kind: [kind, kind && (number ?? version)].filter(Boolean).join(" "),
		venue: place ?? host,
		year: issued?.["date-parts"][0]?.[0],
		url,
	};
}

export const parsePapers = (bibtex: string) =>
	bibtex.trim() === ""
		? []
		: plugins.input.chain(bibtex, { generateGraph: false }).map(toPaper);

const libraries = new Map<string, { bibtex: string; papers: Paper[] }>();

export const libraryOf = (postPath: string) =>
	postPath.replace(/\.mdx$/, ".bib");

export function readPapers(postPath: string) {
	const path = libraryOf(postPath);
	const bibtex = existsSync(path) ? readFileSync(path, "utf8") : "";
	const known = libraries.get(path);
	if (known?.bibtex === bibtex) return known.papers;

	const papers = parsePapers(bibtex);
	libraries.set(path, { bibtex, papers });
	return papers;
}

const text = (value: string): PhrasingContent => ({ type: "text", value });

const element = (
	name: string,
	children: Node[],
	properties: Record<string, unknown> = {},
) =>
	({
		type: `${name}Element`,
		data: { hName: name, hProperties: properties },
		children,
	}) as unknown as PhrasingContent;

const withCommas = (parts: PhrasingContent[]) =>
	parts.flatMap((part, index) => (index === 0 ? [part] : [text(", "), part]));

function reference({ authors, title, kind, venue, year, url }: Paper) {
	const name: PhrasingContent = url
		? { type: "link", url, children: [text(title)] }
		: text(title);
	const place = venue && element("em", [text(venue)]);

	const parts = [
		authors && text(authors),
		name,
		kind && text(kind),
		place,
		year && text(String(year)),
	].filter((part) => typeof part === "object");

	return [...withCommas(parts), text(".")];
}

export const summaryOf = ({ authors, title, year }: Paper) =>
	[authors, title, year].filter(Boolean).join(", ");

const isCite = (node: Node) =>
	node.type === "citeElement" || ("name" in node && node.name === "cite");

export const remarkCitations = () => (tree: Root, file: VFile) => {
	const cited: Paper[] = [];

	visit(tree, "text", (command, index, parent) => {
		const keys = index !== undefined && parent?.children[index + 1];
		const match = command.value.match(COMMAND_PATTERN);
		if (!match || !keys || keys.type !== "mdxTextExpression") return;

		const papers = keys.value.split(",").map((part) => {
			const key = part.trim();
			const paper = readPapers(file.path).find((known) => known.key === key);
			if (!paper) file.fail(`There is no paper named "${key}".`, keys.position);

			return paper;
		});
		cited.push(...papers.filter((paper) => !cited.includes(paper)));

		const inOrder = cited.filter((paper) => papers.includes(paper));
		const links = inOrder.map((paper): PhrasingContent => {
			const number = cited.indexOf(paper) + 1;

			return {
				type: "link",
				url: `#reference-${number}`,
				title: summaryOf(paper),
				children: [text(String(number))],
			};
		});
		const isSilent = match[1] === "no";
		const mark = element("cite", [text("["), ...withCommas(links), text("]")]);

		const before = text(command.value.slice(0, match.index));
		parent.children.splice(index, 2, before, isSilent ? text("") : mark);
		return index + 2;
	});

	visit(tree, isCite, (_, index, parent) => {
		const before =
			index && parent && "children" in parent && parent.children[index - 1];
		if (before && before.type === "text") before.value = before.value.trimEnd();
	});

	file.data.citedKeys = cited.map(({ key }) => key);
	if (cited.length === 0) return;

	tree.children = tree.children.filter(
		(node) =>
			node.type !== "paragraph" ||
			node.children.some((child) => child.type !== "text" || child.value),
	);

	const entries = cited.map((paper, index) =>
		element("li", reference(paper), { id: `reference-${index + 1}` }),
	);
	tree.children.push(
		{ type: "thematicBreak" },
		element("ol", entries, { className: ["references"] }),
	);
};
