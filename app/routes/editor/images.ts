import type { Route } from "./+types/images";
import { saveImage } from "./posts.server";

export async function action({ request }: Route.ActionArgs) {
	const form = await request.formData();
	const name = await saveImage(form.get("image") as File);

	return { url: `/images/${name}` };
}
