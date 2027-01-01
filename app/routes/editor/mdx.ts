import { createProcessor } from "@mdx-js/mdx";
import { mdxOptions } from "../../../mdxOptions.ts";
import type { Route } from "./+types/mdx";

export type CompiledMdx =
	| { code: string }
	| { problem: { message: string; offset: number } };

const mdxProcessor = createProcessor({
	...mdxOptions,
	outputFormat: "function-body",
});

export async function action({
	request,
}: Route.ActionArgs): Promise<CompiledMdx> {
	const source = await request.text();

	try {
		return { code: String(await mdxProcessor.process(source)) };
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
