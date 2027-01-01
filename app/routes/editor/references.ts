import { globSync } from "node:fs";
import { basename } from "node:path";
import { blogs } from "@/blogs";
import { readPapers, summaryOf } from "../../../citations.ts";

export function loader() {
	const posts = Object.entries(blogs).map(([uri, { metadata }]) => ({
		url: `/blog/${uri}`,
		title: metadata.title,
	}));
	const images = globSync("public/images/*.*").map(
		(path) => `/images/${basename(path)}`,
	);

	const papers = readPapers().map((paper) => ({
		key: paper.key,
		summary: summaryOf(paper),
	}));

	return { posts, images, papers };
}
