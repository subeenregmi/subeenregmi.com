import { EditorView } from "@codemirror/view";
import { useRef, useState } from "react";
import BlogLayout from "@/components/blogLayout";
import { PROSE_CLASS } from "@/components/md";
import { cn } from "@/utils";
import type { Route } from "./+types/editor";
import { fetchJsonOrFail } from "./fetchJson";
import MarkdownEditor from "./markdownEditor";
import { NO_PLACE, placeFrom, placeIn } from "./place";
import {
	METADATA_END_PATTERN,
	postFile,
	titleIn,
	withMetadata,
} from "./postFile";
import PostHeader from "./postHeader";
import type { Post } from "./posts.server";
import { newPost, openPost, readPostOrFail } from "./posts.server";
import { usePost } from "./usePost";

export const meta: Route.MetaFunction = () => [
	{ title: "editor | subeen regmi" },
];

export async function loader({ params: { uri }, request }: Route.LoaderArgs) {
	if (!uri) return newPost();

	const isCode = new URL(request.url).searchParams.has("code");
	const opened = await openPost(uri, isCode ? "code" : "edit");
	return { ...opened, fileText: isCode ? readPostOrFail(uri).text : null };
}

export default function Editor({ loaderData }: Route.ComponentProps) {
	const opened = usePost(loaderData, "edit");
	const { post, fileText, save, isSaved, showProblem, openAfterSave } = opened;
	const [problem, setProblem] = useState("");
	const [place, setPlace] = useState(NO_PLACE);
	const editorBox = useRef<HTMLDivElement>(null);

	const isCodeOnly = fileText !== null;

	const openView = () => {
		const editor = editorBox.current?.querySelector<HTMLElement>(".cm-editor");

		return editor ? EditorView.findFromDOM(editor) : null;
	};

	const showCode = async () => {
		const placeInPost = placeIn(openView());
		const { text, isStored } = await save()
			.then(() => fetchJsonOrFail(`/api/posts/${post.uri}`))
			.then(({ text }) => ({ text, isStored: true }))
			.catch(() => ({ text: postFile(post, post.body), isStored: isSaved() }));

		setPlace(placeFrom(placeInPost, post.body, text));
		opened.showStored(post, text, isStored);
	};

	const showPost = async () => {
		if (fileText === null) return;

		const placeInFile = placeIn(openView());
		const parsed: Post = await fetchJsonOrFail(`/api/posts/${post.uri}`, {
			method: "POST",
			body: JSON.stringify({ text: fileText }),
		});

		setPlace(placeFrom(placeInFile, fileText, parsed.body));
		opened.showStored(parsed, null, isSaved());
	};

	const changeHeader = (changes: Partial<Post>) => {
		opened.change(changes);
		const view = openView();
		if (!isCodeOnly || !view) return;

		const text = view.state.doc.toString();
		const next = withMetadata(text, changes);
		const to = text.search(METADATA_END_PATTERN);
		const insert = next.slice(0, next.length - text.length + to);
		view.dispatch({ changes: { from: 0, to, insert } });
	};

	return (
		<BlogLayout>
			<PostHeader
				page={opened.page}
				post={post}
				status={opened.status}
				problem={problem || opened.saveProblem}
				onChange={changeHeader}
				onOpen={(page) => {
					if (page === "code") showCode().catch(showProblem);
					else if (page === "edit") showPost().catch(showProblem);
					else openAfterSave(page);
				}}
			/>
			<div
				ref={editorBox}
				className={cn(
					PROSE_CLASS,
					isCodeOnly &&
						"overflow-clip rounded-[10px] border border-line bg-code",
				)}
			>
				<MarkdownEditor
					key={isCodeOnly ? "file" : "post"}
					initialText={fileText ?? post.body}
					isCodeOnly={isCodeOnly}
					place={place}
					onChange={(text) => {
						setProblem("");
						if (!isCodeOnly) {
							opened.change({ body: text });
							return;
						}

						const title = titleIn(text);
						if (title !== undefined) opened.change({ title });
						opened.setFileText(text);
					}}
					onProblem={setProblem}
					onOpenReference={(key) => openAfterSave("refs", `#${key}`)}
				/>
			</div>
		</BlogLayout>
	);
}
