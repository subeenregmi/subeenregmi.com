import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import rehypeShiki from "@shikijs/rehype";
import tailwindcss from "@tailwindcss/vite";
import rehypeMathJax from "rehype-mathjax";
import remarkDefinitionList from "remark-definition-list";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { defineConfig } from "vite";
import { codeTheme, consoleLanguage, copyable } from "./highlighting.ts";

export default defineConfig({
	plugins: [
		tailwindcss(),
		mdx({
			remarkPlugins: [remarkGfm, remarkMath, remarkDefinitionList],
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
		}),
		reactRouter(),
	],
	preview: {
		host: "127.0.0.1",
	},
	resolve: {
		tsconfigPaths: true,
	},
});
