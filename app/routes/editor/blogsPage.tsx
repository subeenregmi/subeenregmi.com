import { newestBlogs } from "@/blogs";
import BlogEntry from "@/components/blogEntry";
import BlogLayout from "@/components/blogLayout";
import Title from "@/components/title";
import { formatDate } from "@/utils";
import { SUBTITLE } from "../blogs/blogs";
import type { Route } from "./+types/blogsPage";
import { fetchJsonOrFail } from "./fetchJson";
import PostHeader from "./postHeader";
import { type OpenPost, openPost } from "./posts.server";
import { usePost } from "./usePost";
import VisibilityToggle from "./visibilityToggle";

export { meta } from "../blogs/blogs";

export const loader = ({ request }: Route.LoaderArgs) => {
	const uri = new URL(request.url).searchParams.get("post");

	return uri ? openPost(uri, "blogs") : null;
};

const setHidden = (uri: string, hidden: boolean) =>
	fetchJsonOrFail(`/api/posts/${uri}`, {
		method: "PATCH",
		body: JSON.stringify({ hidden }),
	}).catch(({ message }) => window.alert(message));

const Entries = ({
	onHide,
}: {
	onHide: (uri: string, hidden: boolean) => void;
}) => (
	<>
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
						onToggle={() => onHide(uri, !metadata.hidden)}
					/>
				</span>
			</BlogEntry>
		))}
	</>
);

const PostBlogs = ({ opened }: { opened: OpenPost }) => {
	const { post, status, saveProblem, change, openAfterSave } = usePost(
		opened,
		"blogs",
	);

	return (
		<BlogLayout>
			<PostHeader
				page="blogs"
				post={post}
				status={status}
				problem={saveProblem}
				onChange={change}
				onOpen={openAfterSave}
			/>
			<Entries
				onHide={(uri, hidden) =>
					uri === opened.post.uri ? change({ hidden }) : setHidden(uri, hidden)
				}
			/>
		</BlogLayout>
	);
};

export default function BlogsPage({ loaderData }: Route.ComponentProps) {
	if (loaderData) return <PostBlogs opened={loaderData} />;

	return (
		<BlogLayout>
			<Title title="BLOGS" subtitle={SUBTITLE} />
			<hr className="my-6" />
			<Entries onHide={setHidden} />
		</BlogLayout>
	);
}
