import type { Route } from "./+types/papers";
import { findPaper, savePaper } from "./papers.server";

export async function action({ request, params }: Route.ActionArgs) {
	const text = (await request.text()).trim();

	const isLookup = request.method === "PUT";
	return isLookup
		? findPaper(params.uri, text)
		: { key: await savePaper(params.uri, text) };
}
