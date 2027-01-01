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
	selectLine,
} from "@codemirror/commands";
import { javascript } from "@codemirror/lang-javascript";
import {
	bracketMatching,
	foldGutter,
	foldKeymap,
	indentUnit,
} from "@codemirror/language";
import {
	highlightSelectionMatches,
	selectNextOccurrence,
} from "@codemirror/search";
import { EditorState, Prec } from "@codemirror/state";
import {
	drawSelection,
	EditorView,
	keymap,
	lineNumbers,
} from "@codemirror/view";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useBeforeUnload } from "react-router";
import { cn } from "@/utils";
import { codeOnlyTheme, codePanelTheme, editorTheme } from "./editorTheme";
import { fetchJsonOrFail } from "./fetchJson";
import { foldMark } from "./folds";
import { folderOf } from "./jsx";
import {
	fixAndFormat,
	formatKeymap,
	languageActions,
	unlessFixing,
} from "./languageActions";
import { codeHelp } from "./languageClient";
import { completeCode, suggestionLooks } from "./languageCompletions";
import { componentTyping } from "./tagTyping";
import { vimKeys } from "./vimKeys";

const SAVE_DELAY_MS = 500;
const BRACKETS = ["(", "[", "{", "'", '"', "`"];
const closeBeforeBackquote = Prec.high(
	EditorState.languageData.of(() => [
		{ closeBrackets: { brackets: BRACKETS, before: ")]}:;>`" } },
	]),
);
const selectionKeymap = [
	{ key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
	{ key: "Mod-l", run: selectLine, preventDefault: true },
];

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

	const closePanel = useEffectEvent(onClose);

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
						vimKeys({ save: fixAndFormat, quit: () => closePanel() }),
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
						componentTyping,
						closeBeforeBackquote,
						languageActions,
						EditorState.allowMultipleSelections.of(true),
						drawSelection(),
						highlightSelectionMatches({ highlightWordAroundCursor: true }),
						autocompletion({
							...suggestionLooks,
							override: [unlessFixing((context) => completeCode(context))],
						}),
						codeHelp(path),
						keymap.of([
							...formatKeymap,
							...selectionKeymap,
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
				<output
					className={cn("truncate", saveProblem && "text-sred")}
					title={saveProblem || status}
				>
					{saveProblem || status}
				</output>
				<button
					type="button"
					className="shrink-0 cursor-pointer underline underline-offset-[2.5px] hover:text-ink"
					onClick={onClose}
				>
					close
				</button>
			</div>
			<div ref={container} />
		</section>
	);
}
