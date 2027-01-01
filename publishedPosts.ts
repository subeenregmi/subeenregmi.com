import { globSync, readFileSync } from "node:fs";

export const METADATA_PATTERN = /^export const metadata = \{\n.*?^\}\n+/ms;
const HIDDEN_PATTERN = /^\s*hidden:\s*true\b/m;

const isHidden = (path: string) => {
	const [metadata = ""] =
		readFileSync(path, "utf8").match(METADATA_PATTERN) ?? [];

	return HIDDEN_PATTERN.test(metadata);
};

export const hiddenPosts = () => globSync("blogs/*.mdx").filter(isHidden);

export const publishedPosts = () =>
	globSync("blogs/*.mdx").filter((path) => !isHidden(path));
