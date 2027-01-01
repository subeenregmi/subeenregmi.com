import { blogs } from "@/blogs";
import BlogLayout from "@/components/blogLayout";
import PostContent from "@/components/postContent";
import { ErrorBoundary as SiteProblem } from "@/root";
import { loader as checkPost } from "../blog/blog";
import type { Route } from "./+types/viewPage";
import PostHeader from "./postHeader";
import { type OpenPost, openPost } from "./posts.server";
import { usePost } from "./usePost";

export const meta: Route.MetaFunction = ({ loaderData }) => [
	{ title: `${loaderData?.post.title ?? "404"} | subeen regmi` },
];

export async function loader(args: Route.LoaderArgs) {
	const opened = await openPost(args.params.uri, "view");
	const isPage = args.request.headers.get("Accept")?.includes("text/html");
	if (isPage) await checkPost(args);

	return opened;
}

const ViewHeader = ({ opened }: { opened: OpenPost }) => {
	const { post, status, saveProblem, change, openAfterSave } = usePost(
		opened,
		"view",
	);

	return (
		<PostHeader
			page="view"
			post={post}
			status={status}
			problem={saveProblem}
			onChange={change}
			onOpen={openAfterSave}
		/>
	);
};

export default function ViewPage({
	loaderData,
	params: { uri },
}: Route.ComponentProps) {
	return (
		<BlogLayout>
			<ViewHeader opened={loaderData} />
			{Object.hasOwn(blogs, uri) && <PostContent uri={uri} />}
		</BlogLayout>
	);
}

export function ErrorBoundary({
	error,
	loaderData,
	params,
}: Route.ErrorBoundaryProps) {
	if (!loaderData) return <SiteProblem error={error} params={params} />;

	const { message, stack } = error as Error;

	return (
		<BlogLayout>
			<ViewHeader opened={loaderData} />
			<p className="font-code text-sred">{message}</p>
			<pre className="mt-4 text-sm">
				<code>{stack}</code>
			</pre>
		</BlogLayout>
	);
}
