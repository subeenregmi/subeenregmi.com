import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import BlogLayout from "@/components/blogLayout";
import { PROSE_CLASS } from "@/components/md";
import { cn } from "@/utils";
import type { Route } from "./+types/editor";
import { fetchJsonOrFail } from "./fetchJson";
import MarkdownEditor from "./markdownEditor";
import { NO_PLACE, placeFrom, placeIn } from "./place";
import { postFile } from "./postFile";
import type { Post, SavedPost } from "./posts.server";
import { newPost, openPost } from "./posts.server";
import { slugOf } from "./slug";
import VisibilityToggle from "./visibilityToggle";

const NOT_FOUND = 404;
const SAVE_DELAY_MS = 500;
const PAGE_CHECK_MS = 100;
const MAX_PAGE_CHECKS = 50;
const TITLE_PATTERN = /\btitle:\s*(["'])((?:\\.|(?!\1).)*)\1/;

export const meta: Route.MetaFunction = () => [
	{ title: "editor | subeen regmi" },
];

export const loader = ({ params: { uri } }: Route.LoaderArgs) =>
	uri ? openPost(uri) : newPost();

const focusOn = (selector: string) =>
	document.querySelector<HTMLElement>(selector)?.focus();

async function openWhenServed(url: string) {
	for (let check = 0; check < MAX_PAGE_CHECKS; check++) {
		const { status } = await fetch(url);
		if (status !== NOT_FOUND) break;

		await new Promise((resolve) => setTimeout(resolve, PAGE_CHECK_MS));
	}

	window.location.assign(url);
}

interface LineFieldProps {
	label: string;
	value: string;
	className: string;
	onChange: (value: string) => void;
	onEnter: () => void;
}

const LineField = ({
	label,
	value,
	className,
	onChange,
	onEnter,
}: LineFieldProps) => (
	<textarea
		aria-label={label}
		placeholder={label}
		rows={1}
		className={cn(
			"block w-full -my-[0.25em] py-[0.25em] resize-none field-sizing-content bg-transparent outline-none placeholder:text-ink-muted",
			className,
		)}
		value={value}
		onChange={({ target }) => onChange(target.value.replaceAll("\n", " "))}
		onKeyDown={(event) => {
			if (event.key !== "Enter") return;

			event.preventDefault();
			onEnter();
		}}
	/>
);

export default function Editor({ loaderData }: Route.ComponentProps) {
	const [post, setPost] = useState<Post>(loaderData.post);
	const [status, setStatus] = useState("");
	const [problem, setProblem] = useState("");
	const [saveProblem, setSaveProblem] = useState("");
	const [fileText, setFileText] = useState<string | null>(null);
	const [place, setPlace] = useState(NO_PLACE);

	const isCodeOnly = fileText !== null;
	const draft = isCodeOnly
		? { uri: post.uri, text: fileText }
		: { uri: post.uri, post };
	const content = JSON.stringify(draft);
	const savedContent = useRef(content);
	const savedVersion = useRef<SavedPost | null>(loaderData.saved);
	const saving = useRef<Promise<void>>(Promise.resolve());
	const editorBox = useRef<HTMLDivElement>(null);

	const isNewPost = loaderData.saved === null;
	const followsTitle = isNewPost && post.uri === slugOf(post.title);
	const referencesUrl = `/references/${post.uri}`;

	const isSaved = () => savedContent.current === content;

	const save = () => {
		saving.current = saving.current
			.catch(() => {})
			.then(async () => {
				if (isSaved()) return;

				if (post.uri === "") throw new Error("the post needs a title");

				savedVersion.current = await fetchJsonOrFail(`/api/posts/${post.uri}`, {
					method: "PUT",
					body: JSON.stringify({ ...draft, saved: savedVersion.current }),
				});
				savedContent.current = content;

				window.history.replaceState(null, "", `/editor/${post.uri}`);
				setStatus("saved");
				setSaveProblem("");
			});

		return saving.current;
	};

	const showProblem = ({ message }: Error) =>
		setSaveProblem(`not saved, ${message}`);

	const openAfterSave = (url: string) => {
		save()
			.then(() => openWhenServed(url))
			.catch(showProblem);
	};

	const saveAndOpen = (url: string) => (event: MouseEvent) => {
		event.preventDefault();
		openAfterSave(url);
	};

	const placeNow = () =>
		placeIn(editorBox.current?.querySelector(".cm-editor") ?? null);

	const showCode = async () => {
		const placeInPost = placeNow();
		const { text, isStored } = await save()
			.then(() => fetchJsonOrFail(`/api/posts/${post.uri}`))
			.then(({ text }) => ({ text, isStored: true }))
			.catch(() => ({ text: postFile(post, post.body), isStored: isSaved() }));

		if (isStored) {
			savedContent.current = JSON.stringify({ uri: post.uri, text });
		}
		setPlace(placeFrom(placeInPost, post.body, text));
		setFileText(text);
	};

	const showPreview = async () => {
		if (fileText === null) return;

		const placeInFile = placeNow();
		const opened: Post = await fetchJsonOrFail(`/api/posts/${post.uri}`, {
			method: "POST",
			body: JSON.stringify({ text: fileText }),
		});

		if (isSaved()) {
			const { uri } = opened;
			savedContent.current = JSON.stringify({ uri, post: opened });
		}
		setPlace(placeFrom(placeInFile, fileText, opened.body));
		setPost(opened);
		setFileText(null);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: a save starts only when the content changes
	useEffect(() => {
		if (isSaved()) {
			setSaveProblem("");
			return;
		}

		const timer = setTimeout(() => save().catch(showProblem), SAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [content]);

	useBeforeUnload((event) => {
		if (!isSaved()) event.preventDefault();
	});

	const shownProblem = problem || saveProblem;
	const message = shownProblem || status;

	return (
		<BlogLayout>
			{!isCodeOnly && (
				<>
					<LineField
						label="title"
						value={post.title}
						className="text-3xl/8.5 md:text-[3.25rem]/13 font-bold"
						onChange={(title) => {
							const uri = followsTitle ? slugOf(title) : post.uri;
							setPost({ ...post, title, uri });
						}}
						onEnter={() => focusOn("[aria-label=description]")}
					/>
					<LineField
						label="description"
						value={post.description}
						className="text-lg/6 md:text-xl/7 text-ink-soft"
						onChange={(description) => setPost({ ...post, description })}
						onEnter={() => focusOn("[aria-label=post]")}
					/>
				</>
			)}
			<div className="sticky top-0 z-10 mt-1 py-2 bg-page flex flex-wrap md:flex-nowrap items-baseline gap-x-4 font-code text-sm text-ink-muted">
				<a
					href="/blogs"
					className="hover:text-ink-soft"
					onClick={saveAndOpen("/blogs")}
				>
					blogs
				</a>
				{post.uri !== "" && (
					<a
						href={referencesUrl}
						className="hover:text-ink-soft"
						onClick={saveAndOpen(referencesUrl)}
					>
						refs
					</a>
				)}
				<label className="flex grow shrink-0 min-w-36">
					/blog/
					<input
						aria-label="url"
						className="w-0 grow bg-transparent outline-none text-ink-soft"
						value={post.uri}
						onChange={({ target }) => setPost({ ...post, uri: target.value })}
					/>
				</label>
				{!isCodeOnly && (
					<input
						type="date"
						aria-label="date"
						className="bg-transparent outline-none"
						required
						value={post.date}
						onChange={({ target }) => {
							if (target.value) setPost({ ...post, date: target.value });
						}}
					/>
				)}
				<output
					className={cn(
						"min-w-0 truncate",
						shownProblem &&
							"absolute inset-x-0 top-full pb-2 bg-page text-sred hover:whitespace-normal",
					)}
					title={message}
				>
					{message}
				</output>
				{!isCodeOnly && (
					<VisibilityToggle
						isHidden={post.hidden}
						onToggle={() => setPost({ ...post, hidden: !post.hidden })}
					/>
				)}
				<button
					type="button"
					className="hover:text-ink cursor-pointer underline underline-offset-[2.5px]"
					onMouseDown={(event) => event.preventDefault()}
					onClick={() =>
						(isCodeOnly ? showPreview() : showCode()).catch(showProblem)
					}
				>
					{isCodeOnly ? "preview" : "code"}
				</button>
				<a
					href={`/blog/${post.uri}`}
					className="hover:text-ink underline underline-offset-[2.5px]"
					onClick={saveAndOpen(`/blog/${post.uri}`)}
				>
					view
				</a>
			</div>
			<hr className="mt-4 mb-6" />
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
							setPost((current) => ({ ...current, body: text }));
							return;
						}

						const title = text.match(TITLE_PATTERN)?.[2] ?? "";
						const uri = followsTitle ? slugOf(title) : post.uri;
						setPost({ ...post, title, uri });
						setFileText(text);
					}}
					onProblem={setProblem}
					onOpenReference={(key) => openAfterSave(`${referencesUrl}#${key}`)}
				/>
			</div>
		</BlogLayout>
	);
}
