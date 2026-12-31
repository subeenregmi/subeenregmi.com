import { Link } from "react-router";
import { blogs } from "@/blogs";
import BlogLayout from "@/components/blogLayout";
import Title from "@/components/title";
import { formatDate } from "@/utils";
import type { Route } from "./+types/blogs";

const SUBTITLE = "technical problems displayed creatively-ish";

export const meta: Route.MetaFunction = () => [
	{ title: "blogs | subeen regmi" },
	{ name: "description", content: SUBTITLE },
];

function BlogEntry({
	title,
	uploadedDate,
	description,
	uri,
}: {
	title: string;
	uploadedDate: Date;
	description?: string;
	uri: string;
}) {
	return (
		<div className="mb-8">
			<div className="text-[1.375rem]/6 md:text-2xl/7 flex justify-between gap-4">
				<Link to={`/blog/${uri}`} viewTransition>
					<div className="text-balance hover:text-ink-muted">
						<p>{title}</p>
					</div>
				</Link>
				<p className="text-lg/6 md:text-xl/7 italic text-ink-muted whitespace-nowrap">
					{formatDate(uploadedDate)}
				</p>
			</div>
			<p className="text-lg/5.5 md:-mt-0.5 md:text-xl/6 text-ink-muted text-pretty">
				{description}
			</p>
		</div>
	);
}

export default function BlogEntries() {
	const newestFirst = Object.entries(blogs).sort(
		([, a], [, b]) => b.metadata.date.getTime() - a.metadata.date.getTime(),
	);

	return (
		<BlogLayout>
			<Title title="BLOGS" subtitle={SUBTITLE} />
			<hr className="my-6" />
			{newestFirst.map(([uri, { metadata }]) => (
				<BlogEntry
					key={uri}
					title={metadata.title}
					description={metadata.description}
					uploadedDate={metadata.date}
					uri={uri}
				/>
			))}
		</BlogLayout>
	);
}
