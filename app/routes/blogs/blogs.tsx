import { blogs } from "@/blogs";
import BlogEntry from "@/components/blogEntry";
import BlogLayout from "@/components/blogLayout";
import Title from "@/components/title";
import { formatDate } from "@/utils";
import type { Route } from "./+types/blogs";

const SUBTITLE = "technical problems displayed creatively-ish";

export const meta: Route.MetaFunction = () => [
	{ title: "blogs | subeen regmi" },
	{ name: "description", content: SUBTITLE },
];

export default function BlogEntries() {
	const newestFirst = Object.entries(blogs).sort(
		([, a], [, b]) => b.metadata.date.getTime() - a.metadata.date.getTime(),
	);

	return (
		<BlogLayout>
			<Title title="BLOGS" subtitle={SUBTITLE} />
			<hr className="my-6" />
			{import.meta.env.DEV && (
				<BlogEntry title="+ new post" label="" url="/editor" reloadDocument />
			)}
			{newestFirst.map(([uri, { metadata }]) => (
				<BlogEntry
					key={uri}
					title={metadata.title}
					description={metadata.description}
					label={formatDate(metadata.date)}
					url={import.meta.env.DEV ? `/editor/${uri}` : `/blog/${uri}`}
					reloadDocument={import.meta.env.DEV}
				/>
			))}
		</BlogLayout>
	);
}
