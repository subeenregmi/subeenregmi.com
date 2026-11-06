// useAbsoluteUrl.ts
import {
	type To,
	useHref,
	useLocation,
	useRouteLoaderData,
} from "react-router";
import type { loader as rootLoader } from "@/root";

export function useAbsoluteUrl(to: To) {
	const rootData = useRouteLoaderData<typeof rootLoader>("root");
	if (!rootData) {
		throw new Error("Root loader data is not available");
	}

	const href = useHref(to);
	return new URL(href, rootData.origin).href;
}

export function useAbsoluteHashUrl(id: string) {
	const { pathname, search } = useLocation();
	return useAbsoluteUrl({
		pathname,
		search,
		hash: `#${encodeURIComponent(id)}`,
	});
}
