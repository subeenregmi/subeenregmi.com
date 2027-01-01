import { globSync } from "node:fs";
import { basename } from "node:path";
import { blogs } from "@/blogs";
import { readPapers, summaryOf } from "../../../citations.ts";
import type { Route } from "./+types/references";
import { postPath } from "./posts.server";

export function loader({ params: { uri } }: Route.LoaderArgs) {
	const posts = Object.entries(blogs).map(([uri, { metadata }]) => ({
		url: `/blog/${uri}`,
		title: metadata.title,
	}));
	const images = globSync("public/images/*.*").map(
		(path) => `/images/${basename(path)}`,
	);

	const cited = uri ? readPapers(postPath(uri)) : [];
	const papers = cited.map((paper) => ({
		key: paper.key,
		summary: summaryOf(paper),
	}));

	return { posts, images, papers };
}
