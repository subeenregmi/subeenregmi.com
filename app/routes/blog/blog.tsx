import { data } from "react-router";
import { blogComponents } from "@/blogComponents.tsx";
import { blogs } from "@/blogs.ts";
import BlogLayout from "@/components/blogLayout.tsx";
import { markdownComponents, PROSE_CLASS } from "@/components/md.tsx";
import Title from "@/components/title.tsx";
import BackToEditor from "../editor/backToEditor.tsx";
import type { Route } from "./+types/blog.tsx";

const SOURCE_URL =
	"https://github.com/subeenregmi/subeenregmi.com/blob/main/blogs";
const postComponents = { ...markdownComponents, ...blogComponents };

export async function loader({ params }: Route.LoaderArgs) {
	if (!Object.hasOwn(blogs, params.uri)) {
		throw data("Blog not found", { status: 404 });
	}
}

export const meta: Route.MetaFunction = ({ params }) => {
	const { title, description } = blogs[params.uri].metadata;

	return [
		{ title: `${title} | subeen regmi` },
		{ name: "description", content: description },
	];
};

export default function Blog({ params }: Route.ComponentProps) {
	const { default: Content, metadata } = blogs[params.uri];

	const source = import.meta.env.DEV
		? { label: "edit this post", url: `/editor/${params.uri}` }
		: {
				label: "view this post on github",
				url: `${SOURCE_URL}/${params.uri}.mdx`,
			};

	return (
		<BlogLayout source={source}>
			{import.meta.env.DEV && <BackToEditor uri={params.uri} />}
			<Title title={metadata.title} />
			<hr className="my-6" />
			<div className={PROSE_CLASS}>
				<Content components={postComponents} />
			</div>
		</BlogLayout>
	);
}
