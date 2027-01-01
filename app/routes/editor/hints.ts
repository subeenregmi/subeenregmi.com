import { fetchJsonOrFail } from "./fetchJson";
import type { loader as loadReferences } from "./references";
import type { loader as loadSyntax } from "./syntax";

export type References = ReturnType<typeof loadReferences>;
type Syntax = ReturnType<typeof loadSyntax>;

let syntax: Promise<Syntax> | undefined;

export function fetchSyntax() {
	syntax ??= fetchJsonOrFail("/api/syntax").catch((error) => {
		syntax = undefined;
		throw error;
	});

	return syntax;
}

export const fetchReferences = (): Promise<References> =>
	fetchJsonOrFail("/api/references");
