import type { Route } from "./+types/post";
import {
	parseFile,
	readPostOrFail,
	saveFile,
	savePost,
	setHidden,
} from "./posts.server";

export const loader = ({ params: { uri = "" } }: Route.LoaderArgs) =>
	readPostOrFail(uri);

export async function action({
	request,
	params: { uri = "" },
}: Route.ActionArgs) {
	const { post, text, hidden, saved } = await request.json();

	switch (request.method) {
		case "PATCH":
			return setHidden(uri, hidden);
		case "POST":
			return parseFile(uri, text);
		default:
			return post
				? savePost({ ...post, uri }, saved)
				: saveFile(uri, text, saved);
	}
}
