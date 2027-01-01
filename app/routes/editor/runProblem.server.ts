import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { evaluate } from "@mdx-js/mdx";
import type { Root } from "mdast";
import * as jsxRuntime from "react/jsx-runtime";
import { EXIT, visit } from "unist-util-visit";
import { blogComponents } from "@/blogComponents";
import { mdxOptions } from "../../../mdxOptions.ts";

const UNDEFINED_PATTERN = /^([\w$]+) is not defined$/;
const NO_COMPONENT_PATTERN = /^Expected \w+ `([\w$]+)[^`]*` to be defined/;

export interface ShownText {
	source: string;
	tree: Root;
}

function lineOf(name: string, { source, tree }: ShownText) {
	const escaped = name.replaceAll("$", "\\$");
	const pattern = new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`);
	let line = 1;

	visit(tree, (node) => {
		if (!node.type.startsWith("mdx")) return;

		const firstChild = "children" in node ? node.children[0] : undefined;
		const start = node.position?.start.offset ?? 0;
		const end =
			firstChild?.position?.start.offset ?? node.position?.end.offset ?? 0;
		const index = source.slice(start, end).search(pattern);
		if (index < 0) return;

		line = source.slice(0, start + index).split("\n").length;
		return EXIT;
	});

	return line;
}

function importsOf(tree: Root) {
	const imports: { from: string; line: number }[] = [];

	visit(tree, "mdxjsEsm", ({ data }) => {
		for (const statement of data?.estree?.body ?? []) {
			if (statement.type !== "ImportDeclaration") continue;

			const from = String(statement.source.value);
			imports.push({ from, line: statement.loc?.start.line ?? 1 });
		}
	});

	return imports;
}

export async function runProblem(
	file: string,
	path: string,
	shown: ShownText,
): Promise<string | null> {
	const imports = importsOf(shown.tree);
	for (const { from, line } of imports) {
		const isRelative = from.startsWith(".");
		const module = isRelative ? resolve(dirname(path), from) : from;

		try {
			await import(/* @vite-ignore */ module);
		} catch {
			return `line ${line}: the site cannot import "${from}"`;
		}
	}
	if (imports.length > 0) return null;

	try {
		const baseUrl = pathToFileURL(resolve(path));
		const options = { ...mdxOptions, ...jsxRuntime, baseUrl };
		const { default: renderContent } = await evaluate(
			{ value: file, path },
			options,
		);
		await renderContent({ components: blogComponents });

		return null;
	} catch (error) {
		const { message } = error as Error;

		const [, undefinedName] = message.match(UNDEFINED_PATTERN) ?? [];
		if (undefinedName) {
			return `line ${lineOf(undefinedName, shown)}: ${message}`;
		}

		const [, tag] = message.match(NO_COMPONENT_PATTERN) ?? [];
		return tag
			? `line ${lineOf(tag, shown)}: there is no component <${tag} />`
			: message;
	}
}
