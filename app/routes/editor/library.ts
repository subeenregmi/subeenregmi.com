import type { Route } from "./+types/library";
import { saveLibrary } from "./papers.server";

export async function action({ request }: Route.ActionArgs) {
	const { bibtex, revision } = await request.json();

	return saveLibrary(bibtex, revision);
}
