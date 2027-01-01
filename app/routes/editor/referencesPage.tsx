import {
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
} from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
} from "@codemirror/commands";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import BlogLayout from "@/components/blogLayout";
import { PROSE_CLASS } from "@/components/md";
import { cn } from "@/utils";
import type { Route } from "./+types/referencesPage";
import { bibtexLanguage, entryTemplates } from "./bibtex";
import { codeOnlyTheme, editorTheme } from "./editorTheme";
import { fetchJsonOrFail } from "./fetchJson";
import { RenderedMdx } from "./mdxBlock";
import { openPostUri } from "./openPost";
import { isPaper } from "./paperSource";
import { citedKeysIn, readLibrary } from "./papers.server";
import PostHeader from "./postHeader";
import { openPost } from "./posts.server";
import { SAVED, usePost } from "./usePost";

const SAVE_DELAY_MS = 500;
const KEY_PATTERN = /^@\w+\s*\{\s*([^,\s]+)/gm;

export const meta: Route.MetaFunction = () => [
	{ title: "references | subeen regmi" },
];

export const loader = async ({ params: { uri } }: Route.LoaderArgs) => ({
	opened: await openPost(uri, "refs"),
	library: readLibrary(uri),
	citedKeys: await citedKeysIn(uri),
});

const keysOf = (bibtex: string) =>
	[...bibtex.matchAll(KEY_PATTERN)].map(([, key]) => key);

function showEntry(view: EditorView, key: string) {
	const text = view.state.doc.toString();
	const entry = [...text.matchAll(KEY_PATTERN)].find(
		([, known]) => known === key,
	);
	if (!entry) return;

	view.dispatch({
		selection: { anchor: entry.index + entry[0].length },
		effects: EditorView.scrollIntoView(entry.index, { y: "center" }),
	});
	view.focus();
}

export default function ReferencesPage({
	loaderData: { opened, library, citedKeys },
}: Route.ComponentProps) {
	const { post, change, openAfterSave, ...header } = usePost(opened, "refs");
	const container = useRef<HTMLDivElement>(null);
	const editor = useRef<EditorView>(null);
	const [bibtex, setBibtex] = useState(library.bibtex);
	const [saved, setSaved] = useState(library);
	const [status, setStatus] = useState("");
	const [saveProblem, setSaveProblem] = useState("");
	const [isInBrowser, setIsInBrowser] = useState(false);

	const showProblem = ({ message }: Error) => setStatus(message);

	const pasteEntry = useEffectEvent(
		(event: ClipboardEvent, view: EditorView) => {
			const text = event.clipboardData?.getData("text/plain").trim() ?? "";
			const { from, to, head } = view.state.selection.main;
			const isOwnLine = view.state.doc.lineAt(head).text === "";
			const isLink = isPaper(text) && !text.startsWith("@");
			if (!isOwnLine || !isLink) return false;

			setStatus("looking it up");
			fetchJsonOrFail(`/api/papers/${openPostUri()}`, {
				method: "PUT",
				body: text,
			})
				.then(({ key, entry }) => {
					if (entry) view.dispatch({ changes: { from, to, insert: entry } });
					showEntry(view, key);
				})
				.catch(showProblem);
			return true;
		},
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the editor owns its text after the first render
	useEffect(() => {
		const view = new EditorView({
			parent: container.current ?? undefined,
			doc: library.bibtex,
			extensions: [
				editorTheme,
				codeOnlyTheme,
				bibtexLanguage,
				entryTemplates,
				history(),
				closeBrackets(),
				placeholder("Paste a link or a DOI, or type @ for a new entry."),
				keymap.of([
					...closeBracketsKeymap,
					...completionKeymap,
					...historyKeymap,
					...defaultKeymap,
					indentWithTab,
				]),
				EditorView.lineWrapping,
				EditorView.contentAttributes.of({ "aria-label": "references" }),
				EditorView.domEventHandlers({ paste: pasteEntry }),
				EditorView.updateListener.of(({ docChanged, state }) => {
					if (docChanged) setBibtex(state.doc.toString());
				}),
			],
		});
		editor.current = view;
		setIsInBrowser(true);
		showEntry(view, decodeURIComponent(window.location.hash.slice(1)));

		return () => view.destroy();
	}, []);

	const isSaved = bibtex === saved.bibtex;

	const saveLibrary = async () => {
		if (isSaved) return true;

		try {
			const url = `/api/library/${openPostUri()}`;
			const body = JSON.stringify({ bibtex, revision: saved.revision });
			const { revision } = await fetchJsonOrFail(url, { method: "PUT", body });
			setSaved({ bibtex, revision });
			setStatus(SAVED);
			return true;
		} catch (error) {
			setSaveProblem(`not saved, ${(error as Error).message}`);
			return false;
		}
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: a save starts only when the text changes
	useEffect(() => {
		if (isSaved) {
			setSaveProblem("");
			return;
		}

		const timer = setTimeout(saveLibrary, SAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [bibtex, saved]);

	useBeforeUnload((event) => {
		if (!isSaved) event.preventDefault();
	});

	const keys = keysOf(saved.bibtex);
	const cited = citedKeys?.filter((key) => keys.includes(key)) ?? keys;
	const lists = [
		{ title: null, keys: cited },
		{
			title: "not cited in the post",
			keys: keys.filter((key) => !cited.includes(key)),
		},
	];

	return (
		<BlogLayout>
			<PostHeader
				page="refs"
				post={post}
				status={status || header.status}
				problem={saveProblem || header.saveProblem}
				onChange={change}
				onOpen={async (page) => {
					if (await saveLibrary()) openAfterSave(page);
				}}
			/>
			<div ref={container} />
			{isInBrowser &&
				lists
					.filter(({ keys }) => keys.length > 0)
					.map(({ title, keys }) => (
						// biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the same entries are in the editor above
						<div
							key={title}
							className={cn(
								PROSE_CLASS,
								"cm-references mt-8",
								title &&
									"[&_hr]:hidden [&_li]:pl-0! [&_li]:before:content-none!",
							)}
							onClick={({ target }) => {
								const item =
									target instanceof Element &&
									target.closest("[id^=reference-]");
								const isLink = target instanceof Element && target.closest("a");
								if (!item || isLink || !editor.current) return;

								const number = Number(item.id.slice("reference-".length));
								showEntry(editor.current, keys[number - 1]);
							}}
						>
							{title && <p className="text-sm text-ink-muted">{title}</p>}
							<RenderedMdx
								key={saved.revision}
								source={`{/* ${saved.revision} */}\n\n\\nocite{${keys.join(",")}}`}
							/>
						</div>
					))}
		</BlogLayout>
	);
}
