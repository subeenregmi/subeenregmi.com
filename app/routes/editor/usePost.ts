import { useEffect, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import { fetchJsonOrFail } from "./fetchJson";
import { type PostPage, pageUrl } from "./postPages";
import type { OpenPost, Post } from "./posts.server";
import { slugOf } from "./slug";

export const SAVED = "saved";
const NOT_FOUND = 404;
const SAVE_DELAY_MS = 500;
const PAGE_CHECK_MS = 100;
const MAX_PAGE_CHECKS = 50;
const REDIRECTED_PAGES: PostPage[] = ["blogs", "view"];

async function waitUntilServed(url: string) {
	for (let check = 0; check < MAX_PAGE_CHECKS; check++) {
		const { status } = await fetch(url, { headers: { Accept: "text/html" } });
		if (status !== NOT_FOUND) break;

		await new Promise((resolve) => setTimeout(resolve, PAGE_CHECK_MS));
	}
}

const contentOf = (post: Post, fileText: string | null) =>
	JSON.stringify(
		fileText === null
			? { uri: post.uri, post }
			: { uri: post.uri, text: fileText },
	);

export function usePost(opened: OpenPost, openPage: PostPage) {
	const [post, setPost] = useState(opened.post);
	const [fileText, setFileText] = useState(opened.fileText);
	const [status, setStatus] = useState("");
	const [saveProblem, setSaveProblem] = useState("");

	const page = fileText === null ? openPage : "code";
	const content = contentOf(post, fileText);
	const latestContent = useRef(content);
	latestContent.current = content;
	const savedContent = useRef(content);
	const savedVersion = useRef(opened.saved);
	const saving = useRef(Promise.resolve());

	const isNewPost = opened.saved === null;
	const followsTitle = isNewPost && post.uri === slugOf(post.title);

	const isSaved = () => savedContent.current === content;

	const showProblem = ({ message }: Error) =>
		setSaveProblem(`not saved, ${message}`);

	const save = () => {
		saving.current = saving.current
			.catch(() => {})
			.then(async () => {
				if (isSaved()) return;

				if (post.uri === "") throw new Error("the post needs a title");

				const { metadata, ...saved } = await fetchJsonOrFail(
					`/api/posts/${post.uri}`,
					{
						method: "PUT",
						body: JSON.stringify({
							...JSON.parse(content),
							saved: savedVersion.current,
						}),
					},
				);
				savedVersion.current = saved;
				savedContent.current = content;

				if (!REDIRECTED_PAGES.includes(page)) {
					window.history.replaceState(null, "", pageUrl(page, post.uri));
				}
				setStatus(SAVED);
				setSaveProblem("");

				const isLatest = latestContent.current === content;
				if (isLatest) setPost((current) => ({ ...current, ...metadata }));
			});

		return saving.current;
	};

	const change = (changes: Partial<Post>) =>
		setPost((current) => {
			const { title } = changes;
			const uri =
				title !== undefined && followsTitle ? slugOf(title) : current.uri;

			return { ...current, uri, ...changes };
		});

	const openAfterSave = async (next: PostPage, hash = "") => {
		try {
			await save();
			if (post.uri === "" && next !== "blogs") {
				throw new Error("the post needs a title");
			}

			const url = `${pageUrl(next, post.uri)}${hash}`;
			await waitUntilServed(url);
			window.location.assign(url);
		} catch (error) {
			showProblem(error as Error);
		}
	};

	const showStored = (stored: Post, text: string | null, isStored: boolean) => {
		if (isStored) savedContent.current = contentOf(stored, text);

		const { uri } = stored;
		const shown = text === null ? "edit" : "code";
		if (uri) window.history.replaceState(null, "", pageUrl(shown, uri));
		setPost(stored);
		setFileText(text);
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

	return {
		page,
		post,
		fileText,
		status,
		saveProblem,
		change,
		setFileText,
		save,
		isSaved,
		showProblem,
		openAfterSave,
		showStored,
	};
}
