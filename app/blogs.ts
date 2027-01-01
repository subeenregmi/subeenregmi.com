import type { BlogMetadata } from "*.mdx";
import type { MDXContent } from "mdx/types";

interface BlogModule {
	default: MDXContent;
	metadata: BlogMetadata;
}

const blogModules = import.meta.glob<BlogModule>("/blogs/*.mdx", {
	eager: true,
});

export const blogs = Object.fromEntries(
	Object.entries(blogModules).map(([path, blogModule]) => {
		const uri = path.slice("/blogs/".length, -".mdx".length);

		return [uri, blogModule];
	}),
);

export const newestBlogs = () =>
	Object.entries(blogs).sort(
		([, a], [, b]) => b.metadata.date.getTime() - a.metadata.date.getTime(),
	);
