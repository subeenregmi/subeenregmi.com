import {
	index,
	layout,
	type RouteConfig,
	route,
} from "@react-router/dev/routes";

const blogRoutes = import.meta.env.DEV
	? [
			layout("routes/editor/ownOrigin.ts", [
				route("editor/:uri?", "routes/editor/editor.tsx"),
				route("api/posts/:uri?", "routes/editor/post.ts"),
				route("api/mdx/:uri?", "routes/editor/mdx.ts"),
				route("api/components/:name", "routes/editor/component.ts"),
				route("references/:uri", "routes/editor/referencesPage.tsx"),
				route("api/library/:uri", "routes/editor/library.ts"),
				route("api/papers/:uri", "routes/editor/papers.ts"),
				route("api/references/:uri?", "routes/editor/references.ts"),
				route("api/syntax", "routes/editor/syntax.ts"),
				route("api/highlight", "routes/editor/highlight.ts"),
				route("api/spelling", "routes/editor/spelling.ts"),
				route("images", "routes/editor/images.ts"),
				route("blogs", "routes/editor/blogsPage.tsx"),
				route("blog/:uri", "routes/editor/viewPage.tsx"),
			]),
		]
	: [
			route("blogs", "routes/blogs/blogs.tsx"),
			route("blog/:uri", "routes/blog/blog.tsx"),
		];

export default [
	index("index.tsx"),
	route("whoami", "routes/whoami/whoami.tsx"),
	...blogRoutes,
] satisfies RouteConfig;
