import { blogComponents } from "@/blogComponents.tsx";
import { blogs } from "@/blogs.ts";
import { markdownComponents, PROSE_CLASS } from "@/components/md.tsx";

export default function PostContent({ uri }: { uri: string }) {
	const { default: Content } = blogs[uri];

	return (
		<div className={PROSE_CLASS}>
			<Content components={{ ...markdownComponents, ...blogComponents }} />
		</div>
	);
}
