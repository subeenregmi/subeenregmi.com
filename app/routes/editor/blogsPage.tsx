import { newestBlogs } from "@/blogs";
import BlogEntry from "@/components/blogEntry";
import BlogLayout from "@/components/blogLayout";
import Title from "@/components/title";
import { formatDate } from "@/utils";
import { SUBTITLE } from "../blogs/blogs";
import { fetchJsonOrFail } from "./fetchJson";
import VisibilityToggle from "./visibilityToggle";

export { meta } from "../blogs/blogs";

const setHidden = (uri: string, hidden: boolean) =>
	fetchJsonOrFail(`/api/posts/${uri}`, {
		method: "PATCH",
		body: JSON.stringify({ hidden }),
	}).catch(({ message }) => window.alert(message));

export default function BlogsPage() {
	return (
		<BlogLayout>
			<Title title="BLOGS" subtitle={SUBTITLE} />
			<hr className="my-6" />
			<BlogEntry title="+ new post" label="" url="/editor" reloadDocument />
			{newestBlogs().map(([uri, { metadata }]) => (
				<BlogEntry
					key={uri}
					title={metadata.title}
					description={metadata.description}
					label={formatDate(metadata.date)}
					url={`/editor/${uri}`}
					reloadDocument
					isHidden={metadata.hidden}
				>
					<span className="ml-3 not-italic text-base">
						<VisibilityToggle
							isHidden={metadata.hidden === true}
							onToggle={() => setHidden(uri, !metadata.hidden)}
						/>
					</span>
				</BlogEntry>
			))}
		</BlogLayout>
	);
}
