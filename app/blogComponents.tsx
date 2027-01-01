import type { MDXComponents } from "mdx/types";
import { type ComponentType, lazy, Suspense } from "react";

interface ComponentModule {
	default: ComponentType<object>;
}

const componentModules = import.meta.glob<ComponentModule>(
	"/app/components/blog/*/index.tsx",
);

const loadedComponents: MDXComponents = Object.fromEntries(
	Object.entries(componentModules).map(([path, load]) => {
		const folder = path.split("/").at(-2) ?? "";
		const tag = folder.charAt(0).toUpperCase() + folder.slice(1);

		const LazyComponent = lazy(load);
		const BlogComponent = (props: object) => (
			<Suspense>
				<LazyComponent {...props} />
			</Suspense>
		);

		return [tag, BlogComponent];
	}),
);

export const blogComponents: MDXComponents =
	import.meta.hot?.data.blogComponents ?? loadedComponents;

if (import.meta.hot) {
	import.meta.hot.accept();
	import.meta.hot.data.blogComponents = blogComponents;

	for (const tag of Object.keys(blogComponents)) {
		if (!(tag in loadedComponents)) delete blogComponents[tag];
	}
	for (const [tag, component] of Object.entries(loadedComponents)) {
		const keepsState = tag in blogComponents && !import.meta.env.SSR;
		if (!keepsState) blogComponents[tag] = component;
	}
}
