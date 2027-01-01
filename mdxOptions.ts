import type { Options } from "@mdx-js/rollup";
import rehypeShiki from "@shikijs/rehype";
import rehypeMathJax from "rehype-mathjax";
import remarkDefinitionList from "remark-definition-list";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { remarkCitations } from "./citations.ts";
import { remarkFigures } from "./figures.ts";
import { codeTheme, consoleLanguage, copyable } from "./highlighting.ts";

export const mdxOptions = {
	remarkPlugins: [
		remarkGfm,
		remarkMath,
		remarkDefinitionList,
		remarkFigures,
		remarkCitations,
	],
	rehypePlugins: [
		rehypeMathJax,
		[
			rehypeShiki,
			{
				theme: codeTheme,
				langs: [consoleLanguage],
				lazy: true,
				fallbackLanguage: "text",
				transformers: [copyable],
			},
		],
	],
} satisfies Options;
