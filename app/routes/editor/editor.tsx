import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import BlogLayout from "@/components/blogLayout";
import { PROSE_CLASS } from "@/components/md";
import { cn } from "@/utils";
import type { Route } from "./+types/editor";
import { fetchJsonOrFail } from "./fetchJson";
import MarkdownEditor from "./markdownEditor";
import type { Post, SavedPost } from "./posts.server";
import { newPost, openPost } from "./posts.server";
import { slugOf } from "./slug";
import VisibilityToggle from "./visibilityToggle";

const SAVE_DELAY_MS = 500;
const PAGE_CHECK_MS = 100;
const MAX_PAGE_CHECKS = 50;

export const meta: Route.MetaFunction = () => [
	{ title: "editor | subeen regmi" },
];

export const loader = ({ params: { uri } }: Route.LoaderArgs) =>
	uri ? openPost(uri) : newPost();

const focusOn = (selector: string) =>
	document.querySelector<HTMLElement>(selector)?.focus();

async function openWhenServed(url: string) {
	for (let check = 0; check < MAX_PAGE_CHECKS; check++) {
		const { ok } = await fetch(url);
		if (ok) break;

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
	const [isCodeOnly, setIsCodeOnly] = useState(false);

	const savedPost = useRef<Post>(post);
	const savedVersion = useRef<SavedPost | null>(loaderData.saved);
	const saving = useRef<Promise<void>>(Promise.resolve());

	const isNewPost = loaderData.saved === null;
	const followsTitle = isNewPost && post.uri === slugOf(post.title);
	const referencesUrl = `/references/${post.uri}`;

	const isSaved = () =>
		JSON.stringify(savedPost.current) === JSON.stringify(post);

	const save = () => {
		saving.current = saving.current
			.catch(() => {})
			.then(async () => {
				if (isSaved()) return;

				if (post.uri === "") throw new Error("the post needs a title");

				savedVersion.current = await fetchJsonOrFail(`/api/posts/${post.uri}`, {
					method: "PUT",
					body: JSON.stringify({ post, saved: savedVersion.current }),
				});
				savedPost.current = post;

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

	// biome-ignore lint/correctness/useExhaustiveDependencies: a save starts only when the post changes
	useEffect(() => {
		if (isSaved()) {
			setSaveProblem("");
			return;
		}

		const timer = setTimeout(() => save().catch(showProblem), SAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [post]);

	useBeforeUnload((event) => {
		if (!isSaved()) event.preventDefault();
	});

	const message = problem || saveProblem || status;

	return (
		<BlogLayout>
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
				<output className="min-w-0 truncate" title={message}>
					{message}
				</output>
				<VisibilityToggle
					isHidden={post.hidden}
					onToggle={() => setPost({ ...post, hidden: !post.hidden })}
				/>
				<button
					type="button"
					className="hover:text-ink cursor-pointer underline underline-offset-[2.5px]"
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => setIsCodeOnly(!isCodeOnly)}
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
			<div className={PROSE_CLASS}>
				<MarkdownEditor
					initialText={post.body}
					isCodeOnly={isCodeOnly}
					onChange={(body) => {
						setProblem("");
						setPost((current) => ({ ...current, body }));
					}}
					onProblem={setProblem}
					onOpenReference={(key) => openAfterSave(`${referencesUrl}#${key}`)}
				/>
			</div>
		</BlogLayout>
	);
}
