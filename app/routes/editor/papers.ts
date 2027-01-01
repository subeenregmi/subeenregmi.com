import type { Route } from "./+types/papers";
import { findPaper, savePaper } from "./papers.server";

export async function action({ request }: Route.ActionArgs) {
	const text = (await request.text()).trim();

	const isLookup = request.method === "PUT";
	return isLookup ? findPaper(text) : { key: await savePaper(text) };
}
