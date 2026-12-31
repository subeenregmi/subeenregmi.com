import { data } from "react-router";
import { blogs } from "@/blogs.ts";
import BlogLayout from "@/components/blogLayout.tsx";
import { markdownComponents } from "@/components/md.tsx";
import Title from "@/components/title.tsx";
import type { Route } from "./+types/blog.tsx";

const SOURCE_URL =
	"https://github.com/subeenregmi/subeenregmi.com/blob/main/blogs";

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

	return (
		<BlogLayout sourceUrl={`${SOURCE_URL}/${params.uri}.mdx`}>
			<Title title={metadata.title} />
			<hr className="my-6" />
			<div className="font-prose text-[1.0625rem]/[1.55] md:text-[1.3125rem]/[1.55] font-normal">
				<Content components={markdownComponents} />
			</div>
		</BlogLayout>
	);
}
