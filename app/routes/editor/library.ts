import type { Route } from "./+types/library";
import { saveLibrary } from "./papers.server";

export async function action({ request, params }: Route.ActionArgs) {
	const { bibtex, revision } = await request.json();

	return saveLibrary(params.uri, bibtex, revision);
}
