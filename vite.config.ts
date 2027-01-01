import mdx from "@mdx-js/rollup";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { languageServers } from "./languageServers.ts";
import { mdxOptions } from "./mdxOptions.ts";
import { hiddenPosts } from "./publishedPosts.ts";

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
		const isWritten =
			/\.(?:bib|mdx)$/.test(file) || file.includes("/app/components/blog/");
		if (!isWritten) return;

		const post = file.replace(/\.bib$/, ".mdx");
		const posts = this.environment.moduleGraph.getModulesByFile(post) ?? [];
		const changed = file === post ? modules : [...posts];
		return changed.filter(({ importers }) => importers.size > 0);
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

const withoutHiddenPosts: Plugin = {
	name: "without-hidden-posts",
	apply: "build",
	enforce: "pre",
	transform(code, id) {
		if (!id.endsWith("/app/blogs.ts")) return;

		const allPosts = "/blogs/*.mdx";
		const patterns = [allPosts, ...hiddenPosts().map((path) => `!/${path}`)];
		return code.replace(JSON.stringify(allPosts), JSON.stringify(patterns));
	},
};

export default defineConfig({
	plugins: [
		unstoredPages,
		unbrokenTyping,
		languageServers(),
		publicStyles,
		withoutHiddenPosts,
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
