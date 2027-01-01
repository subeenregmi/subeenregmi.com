import type { Route } from "./+types/component";
import {
	newComponent,
	readComponent,
	saveComponent,
} from "./components.server";

export const loader = ({ params }: Route.LoaderArgs) =>
	readComponent(params.name);

export async function action({ request, params }: Route.ActionArgs) {
	if (request.method === "POST") return newComponent(params.name);

	const { code, revision } = await request.json();
	return saveComponent(params.name, code, revision);
}
