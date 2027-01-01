import type { CompiledMdx } from "./mdx";
import { openPostUri } from "./openPost";

const compiledSources = new Map<string, Promise<CompiledMdx>>();

export function fetchCompiledMdx(source: string) {
	const known = compiledSources.get(source);
	if (known) return known;

	const url = `/api/mdx/${openPostUri()}`;
	const compiled = fetch(url, { method: "POST", body: source })
		.then((response): Promise<CompiledMdx> => response.json())
		.catch((error) => {
			compiledSources.delete(source);
			throw error;
		});
	compiledSources.set(source, compiled);

	return compiled;
}
