import {
	acceptCompletion,
	autocompletion,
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
import { javascript } from "@codemirror/lang-javascript";
import {
	bracketMatching,
	foldGutter,
	foldKeymap,
	indentUnit,
} from "@codemirror/language";
import { formatDocument } from "@codemirror/lsp-client";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import { codeOnlyTheme, codePanelTheme, editorTheme } from "./editorTheme";
import { fetchJsonOrFail } from "./fetchJson";
import { foldMark } from "./folds";
import { folderOf } from "./jsx";
import { codeHelp } from "./languageClient";
import { colorSquares, completeCode } from "./languageCompletions";

const SAVE_DELAY_MS = 500;

interface ComponentEditorProps {
	tag: string;
	onClose: () => void;
}

export default function ComponentEditor({
	tag,
	onClose,
}: ComponentEditorProps) {
	const container = useRef<HTMLDivElement>(null);
	const isUnsaved = useRef(false);
	const [status, setStatus] = useState("");
	const [saveProblem, setSaveProblem] = useState("");

	const folder = folderOf(tag);
	const path = `app/components/blog/${folder}/index.tsx`;
	const url = `/api/components/${folder}`;

	useEffect(() => {
		let view: EditorView | undefined;
		let isClosed = false;
		let timer: ReturnType<typeof setTimeout>;
		let saved = { code: "", revision: "" };
		let saving = Promise.resolve();

		const showProblem = ({ message }: Error) =>
			setSaveProblem(`not saved, ${message}`);

		const save = (code: string) => {
			saving = saving
				.then(async () => {
					if (code !== saved.code) {
						const { revision } = await fetchJsonOrFail(url, {
							method: "PUT",
							body: JSON.stringify({ code, revision: saved.revision }),
						});
						saved = { code, revision };
						setStatus("saved");
					}

					isUnsaved.current = view?.state.doc.toString() !== saved.code;
					setSaveProblem("");
				})
				.catch(showProblem);
		};

		fetchJsonOrFail(url)
			.then((component) => {
				if (isClosed) return;

				saved = component;
				view = new EditorView({
					parent: container.current ?? undefined,
					doc: component.code,
					extensions: [
						codePanelTheme,
						editorTheme,
						codeOnlyTheme,
						javascript({ jsx: true, typescript: true }),
						indentUnit.of("\t"),
						EditorState.tabSize.of(4),
						lineNumbers(),
						foldGutter({ markerDOM: foldMark }),
						EditorView.lineWrapping,
						history(),
						closeBrackets(),
						bracketMatching(),
						autocompletion({
							icons: false,
							addToOptions: colorSquares,
							override: [(context) => completeCode(context)],
						}),
						codeHelp(path),
						keymap.of([
							{ key: "Mod-s", run: formatDocument },
							...closeBracketsKeymap,
							...completionKeymap,
							...historyKeymap,
							...foldKeymap,
							{ key: "Tab", run: acceptCompletion },
							indentWithTab,
							...defaultKeymap,
						]),
						EditorView.contentAttributes.of({ "aria-label": `code of ${tag}` }),
						EditorView.updateListener.of(({ docChanged, state }) => {
							if (!docChanged) return;

							isUnsaved.current = true;
							clearTimeout(timer);
							timer = setTimeout(
								() => save(state.doc.toString()),
								SAVE_DELAY_MS,
							);
						}),
					],
				});
				view.focus();
			})
			.catch(({ message }) => setStatus(message));

		return () => {
			isClosed = true;
			clearTimeout(timer);
			if (!view) return;

			save(view.state.doc.toString());
			view.destroy();
		};
	}, [tag, url, path]);

	useBeforeUnload((event) => {
		if (isUnsaved.current) event.preventDefault();
	});

	return (
		<section
			aria-label={`code of <${tag} />`}
			className="mt-3 overflow-hidden rounded-[10px] border border-line bg-code"
		>
			<div className="flex items-baseline gap-x-4 border-b border-surface-2 px-4 py-2 font-code text-sm text-ink-muted">
				<span className="grow shrink-0">{path}</span>
				<output className="truncate" title={saveProblem || status}>
					{saveProblem || status}
				</output>
				<button
					type="button"
					className="cursor-pointer underline underline-offset-[2.5px] hover:text-ink"
					onClick={onClose}
				>
					close
				</button>
			</div>
			<div ref={container} />
		</section>
	);
}
