import type { MDXComponents } from "mdx/types";
import { type ComponentType, lazy, Suspense } from "react";

interface ComponentModule {
	default: ComponentType<object>;
}

const componentModules = import.meta.glob<ComponentModule>(
	"/app/components/blog/*/index.tsx",
);

export const blogComponents: MDXComponents = Object.fromEntries(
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
