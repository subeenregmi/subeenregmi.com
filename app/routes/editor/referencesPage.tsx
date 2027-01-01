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
import type { Route } from "./+types/referencesPage";
import { bibtexLanguage, entryTemplates } from "./bibtex";
import { codeOnlyTheme, editorTheme } from "./editorTheme";
import { fetchJsonOrFail } from "./fetchJson";
import { RenderedMdx } from "./mdxBlock";
import { isPaper } from "./paperSource";
import { readLibrary } from "./papers.server";

const SAVE_DELAY_MS = 500;
const KEY_PATTERN = /^@\w+\s*\{\s*([^,\s]+)/gm;

export const meta: Route.MetaFunction = () => [
	{ title: "references | subeen regmi" },
];

export const loader = ({ params }: Route.LoaderArgs) => readLibrary(params.uri);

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
	loaderData,
	params: { uri },
}: Route.ComponentProps) {
	const container = useRef<HTMLDivElement>(null);
	const editor = useRef<EditorView>(null);
	const [bibtex, setBibtex] = useState(loaderData.bibtex);
	const [saved, setSaved] = useState(loaderData);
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
			fetchJsonOrFail(`/api/papers/${uri}`, { method: "PUT", body: text })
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
			doc: loaderData.bibtex,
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

	useEffect(() => {
		if (bibtex === saved.bibtex) {
			setSaveProblem("");
			return;
		}

		const timer = setTimeout(() => {
			const body = JSON.stringify({ bibtex, revision: saved.revision });
			fetchJsonOrFail(`/api/library/${uri}`, { method: "PUT", body })
				.then(({ revision }) => {
					setSaved({ bibtex, revision });
					setStatus("saved");
				})
				.catch(({ message }) => setSaveProblem(`not saved, ${message}`));
		}, SAVE_DELAY_MS);
		return () => clearTimeout(timer);
	}, [uri, bibtex, saved]);

	useBeforeUnload((event) => {
		if (bibtex !== saved.bibtex) event.preventDefault();
	});

	const keys = keysOf(saved.bibtex);

	return (
		<BlogLayout>
			<h1 className="text-3xl/8.5 md:text-[3.25rem]/13 font-bold">
				references
			</h1>
			<div className="sticky top-0 z-10 mt-1 py-2 bg-page flex flex-wrap md:flex-nowrap items-baseline gap-x-4 font-code text-sm text-ink-muted">
				<a
					href={`/editor/${uri}`}
					className="shrink-0 hover:text-ink underline underline-offset-[2.5px]"
				>
					← back to post
				</a>
				<a href="/blogs" className="hover:text-ink-soft">
					blogs
				</a>
				<span className="grow shrink-0 text-ink-soft">blogs/{uri}.bib</span>
				<output className="min-w-0 truncate" title={saveProblem || status}>
					{saveProblem || status}
				</output>
			</div>
			<hr className="mt-4 mb-6" />
			<div ref={container} />
			{isInBrowser && keys.length > 0 && (
				// biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the same entries are in the editor above
				<div
					className={`${PROSE_CLASS} cm-references mt-8`}
					onClick={({ target }) => {
						const item =
							target instanceof Element && target.closest("[id^=reference-]");
						const isLink = target instanceof Element && target.closest("a");
						if (!item || isLink || !editor.current) return;

						const number = Number(item.id.slice("reference-".length));
						showEntry(editor.current, keys[number - 1]);
					}}
				>
					<RenderedMdx
						key={saved.revision}
						source={`{/* ${saved.revision} */}\n\n\\nocite{${keys.join(",")}}`}
					/>
				</div>
			)}
		</BlogLayout>
	);
}
