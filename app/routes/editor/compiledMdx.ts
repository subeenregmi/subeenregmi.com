import type { CompiledMdx } from "./mdx";

const compiledSources = new Map<string, Promise<CompiledMdx>>();

export function fetchCompiledMdx(source: string) {
	const known = compiledSources.get(source);
	if (known) return known;

	const compiled = fetch("/api/mdx", { method: "POST", body: source })
		.then((response): Promise<CompiledMdx> => response.json())
		.catch((error) => {
			compiledSources.delete(source);
			throw error;
		});
	compiledSources.set(source, compiled);

	return compiled;
}
