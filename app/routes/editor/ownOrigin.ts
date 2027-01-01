import type { Route } from "./+types/ownOrigin";

const checkOwnOrigin: Route.MiddlewareFunction = ({ request }) => {
	const origin = request.headers.get("origin");
	const isOwn = origin === null || origin === new URL(request.url).origin;
	if (isOwn) return;

	throw Response.json(
		{ message: "Another website cannot use the editor." },
		{ status: 403 },
	);
};

export const middleware = [checkOwnOrigin];
