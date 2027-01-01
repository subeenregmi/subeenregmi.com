import type { Route } from "./+types/post";
import { savePost } from "./posts.server";

export async function action({ request, params }: Route.ActionArgs) {
	const { post, saved } = await request.json();

	return savePost({ ...post, uri: params.uri }, saved);
}
