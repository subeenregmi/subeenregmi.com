import { data } from "react-router";
import { blogs } from "@/blogs.ts";
import BlogLayout from "@/components/blogLayout.tsx";
import PostContent from "@/components/postContent.tsx";
import Title from "@/components/title.tsx";

const SOURCE_URL =
	"https://github.com/subeenregmi/subeenregmi.com/blob/main/blogs";

interface PostArgs {
	params: { uri: string };
}

export async function loader({ params }: PostArgs) {
	if (!Object.hasOwn(blogs, params.uri)) {
		throw data("Blog not found", { status: 404 });
	}
}

export const meta = ({ params }: PostArgs) => {
	const { title, description } = blogs[params.uri].metadata;

	return [
		{ title: `${title} | subeen regmi` },
		{ name: "description", content: description },
	];
};

export default function Blog({ params }: PostArgs) {
	const { metadata } = blogs[params.uri];

	const source = {
		label: "view this post on github",
		url: `${SOURCE_URL}/${params.uri}.mdx`,
	};

	return (
		<BlogLayout source={source}>
			<Title title={metadata.title} />
			<hr className="my-6" />
			<PostContent uri={params.uri} />
		</BlogLayout>
	);
}
