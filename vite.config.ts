import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { mdxOptions } from "./mdxOptions.ts";

const unstoredPages: Plugin = {
	name: "unstored-pages",
	apply: "serve",
	configureServer({ middlewares }) {
		middlewares.use((_, response, next) => {
			response.setHeader("Cache-Control", "no-store");
			next();
		});
	},
};

const unbrokenTyping: Plugin = {
	name: "unbroken-typing",
	apply: "serve",
	hotUpdate({ file, modules }) {
		if (!file.endsWith(".mdx")) return;

		return modules.filter(({ importers }) => importers.size > 0);
	},
};

const publicStyles: Plugin = {
	name: "public-styles",
	apply: "build",
	enforce: "pre",
	transform(code, id) {
		if (!id.endsWith("/app/app.css")) return;

		return `${code}\n@source not "./routes/editor";`;
	},
};

export default defineConfig({
	plugins: [
		unstoredPages,
		unbrokenTyping,
		publicStyles,
		tailwindcss(),
		mdx(mdxOptions),
		reactRouter(),
	],
	optimizeDeps: {
		entries: [
			"app/routes/editor/markdownEditor.tsx",
			"app/components/blog/*/index.tsx",
		],
	},
	preview: {
		host: "127.0.0.1",
	},
	resolve: {
		tsconfigPaths: true,
	},
});
