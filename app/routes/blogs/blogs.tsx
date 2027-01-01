import type { MetaFunction } from "react-router";
import { newestBlogs } from "@/blogs";
import BlogEntry from "@/components/blogEntry";
import BlogLayout from "@/components/blogLayout";
import Title from "@/components/title";
import { formatDate } from "@/utils";

export const SUBTITLE = "technical problems displayed creatively-ish";

export const meta: MetaFunction = () => [
	{ title: "blogs | subeen regmi" },
	{ name: "description", content: SUBTITLE },
];

export default function BlogEntries() {
	return (
		<BlogLayout>
			<Title title="BLOGS" subtitle={SUBTITLE} />
			<hr className="my-6" />
			{newestBlogs().map(([uri, { metadata }]) => (
				<BlogEntry
					key={uri}
					title={metadata.title}
					description={metadata.description}
					label={formatDate(metadata.date)}
					url={`/blog/${uri}`}
				/>
			))}
		</BlogLayout>
	);
}
