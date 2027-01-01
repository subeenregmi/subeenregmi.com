import type { Route } from "./+types/post";
import { savePost, setHidden } from "./posts.server";

export async function action({ request, params }: Route.ActionArgs) {
	if (request.method === "PATCH") {
		const { hidden } = await request.json();
		return setHidden(params.uri, hidden);
	}

	const { post, saved } = await request.json();

	return savePost({ ...post, uri: params.uri }, saved);
}
