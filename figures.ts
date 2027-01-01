import type { Paragraph, PhrasingContent, Root } from "mdast";
import type { Processor } from "unified";
import { visit } from "unist-util-visit";

export function remarkFigures(this: Processor) {
	return (tree: Root) =>
		visit(tree, "paragraph", (paragraph, index, parent) => {
			const [image, ...others] = paragraph.children;
			const isLoneImage = image?.type === "image" && others.length === 0;
			if (!isLoneImage || !image.title || !parent || index === undefined) {
				return;
			}

			const parsed = this.parse(image.title) as Root;
			const caption = parsed.children[0] as Paragraph | undefined;
			image.title = null;

			const figure = {
				type: "figure",
				data: { hName: "figure", hProperties: { className: ["picture"] } },
				children: [
					image,
					{
						type: "caption",
						data: { hName: "figcaption" },
						children: caption?.children ?? [],
					},
				],
			} as unknown as PhrasingContent;
			parent.children.splice(index, 1, figure as never);
		});
}
