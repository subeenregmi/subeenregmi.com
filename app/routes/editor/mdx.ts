import { createProcessor } from "@mdx-js/mdx";
import { mdxOptions } from "../../../mdxOptions.ts";
import type { Route } from "./+types/mdx";
import { postPath } from "./posts.server";

export type CompiledMdx =
	| { code: string }
	| { problem: { message: string; offset: number } };

const mdxProcessor = createProcessor({
	...mdxOptions,
	outputFormat: "function-body",
});

export async function action({
	request,
	params,
}: Route.ActionArgs): Promise<CompiledMdx> {
	const value = await request.text();
	const path = params.uri && postPath(params.uri);

	try {
		return { code: String(await mdxProcessor.process({ value, path })) };
	} catch (error) {
		const { reason, place } = error as {
			reason: string;
			place?: { offset?: number; start?: { offset: number } };
		};

		return {
			problem: {
				message: reason,
				offset: place?.offset ?? place?.start?.offset ?? 0,
			},
		};
	}
}
