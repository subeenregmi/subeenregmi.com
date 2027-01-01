export type PostPage = "blogs" | "refs" | "edit" | "code" | "view";

const PAGE_URLS: Record<PostPage, (uri: string) => string> = {
	blogs: (uri) => (uri ? `/blogs?post=${uri}` : "/blogs"),
	refs: (uri) => `/references/${uri}`,
	edit: (uri) => `/editor/${uri}`,
	code: (uri) => `/editor/${uri}?code`,
	view: (uri) => `/blog/${uri}`,
};

export const pageUrl = (page: PostPage, uri: string) => PAGE_URLS[page](uri);
