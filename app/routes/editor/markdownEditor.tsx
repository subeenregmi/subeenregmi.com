import {
	acceptCompletion,
	closeBrackets,
	closeBracketsKeymap,
	completionKeymap,
} from "@codemirror/autocomplete";
import {
	defaultKeymap,
	history,
	historyKeymap,
	indentWithTab,
	insertNewlineKeepIndent,
} from "@codemirror/commands";
import {
	deleteMarkupBackward,
	insertNewlineContinueMarkupCommand,
	markdown,
} from "@codemirror/lang-markdown";
import { foldGutter, foldKeymap, indentUnit } from "@codemirror/language";
import {
	type Command,
	dropCursor,
	EditorView,
	keymap,
	lineNumbers,
	placeholder,
} from "@codemirror/view";
import { GFM } from "@lezer/markdown";
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { paperHint, pastePaper } from "./citing";
import { codeColors } from "./codeColors";
import {
	continueAfterTag,
	endMarkup,
	insertLink,
	toggleStars,
	toggleTask,
} from "./commands";
import { completions } from "./completions";
import ComponentEditor from "./componentEditor";
import {
	BAR_HEIGHT_PX,
	codeFileTheme,
	codeOnlyTheme,
	editorTheme,
} from "./editorTheme";
import { fetchJsonOrFail } from "./fetchJson";
import { foldMark, foldModuleCode, moduleFolds } from "./folds";
import { fetchSyntax } from "./hints";
import { tagOf } from "./jsx";
import { languageActions } from "./languageActions";
import { noTagHelp, openComponent, startTagHelp } from "./languageClient";
import { followAnchors, followLinks, linkHint } from "./links";
import { editingState, formulaTooltip, livePreview } from "./livePreview";
import { mdxComments, mdxSyntax } from "./markdownSyntax";
import MdxBlock from "./mdxBlock";
import { type Place, positionAfter } from "./place";
import { problems } from "./problems";
import { RenderedBlocks } from "./renderedBlocks";
import { closePostTags, linkedTags, wrapSelection } from "./tagTyping";
import { vimKeys } from "./vimKeys";

const continueMarkup = insertNewlineContinueMarkupCommand({
	nonTightLists: false,
});

const newline: Command = (view) =>
	[continueAfterTag, continueMarkup, insertNewlineKeepIndent].some((run) =>
		run(view),
	);

async function uploadImage(file: File) {
	const form = new FormData();
	form.set("image", file);
	const { url } = await fetchJsonOrFail("/images", {
		method: "POST",
		body: form,
	});

	const alt = file.name.replace(/\.\w+$/, "").replaceAll(/[[\]]/g, "");
	return `![${alt}](${url} "")`;
}

async function insertImages(files: File[], view: EditorView, position: number) {
	const images = await Promise.all(files.map(uploadImage));
	const insert = images.join("\n\n");

	view.dispatch({
		changes: { from: position, insert },
		selection: { anchor: position + insert.length - '")'.length },
	});
}

const imageFiles = (transfer: DataTransfer | null) =>
	[...(transfer?.files ?? [])].filter(({ type }) => type.startsWith("image/"));

interface OpenCode {
	tag: string;
	element?: HTMLElement;
	isLoose?: boolean;
}

interface MarkdownEditorProps {
	initialText: string;
	isCodeOnly: boolean;
	place: Place;
	onChange: (text: string) => void;
	onProblem: (message: string) => void;
	onOpenReference: (key: string) => void;
}

export default function MarkdownEditor({
	initialText,
	isCodeOnly,
	place,
	onChange,
	onProblem,
	onOpenReference,
}: MarkdownEditorProps) {
	const container = useRef<HTMLDivElement>(null);
	const editor = useRef<EditorView>(null);
	const [renderedBlocks] = useState(() => new RenderedBlocks());
	const [openCode, setOpenCode] = useState<OpenCode | null>(null);

	const blocks = useSyncExternalStore(
		renderedBlocks.subscribe,
		renderedBlocks.getAll,
		renderedBlocks.getAll,
	);
	const measure = useCallback(() => editor.current?.requestMeasure(), []);

	const addImages = useEffectEvent(
		(transfer: DataTransfer | null, view: EditorView, position: number) => {
			const files = imageFiles(transfer);
			if (files.length === 0) return false;

			insertImages(files, view, position).catch(({ message }) =>
				onProblem(message),
			);
			return true;
		},
	);
	const reportChange = useEffectEvent(onChange);
	const reportProblem = useEffectEvent(onProblem);
	const openReference = useEffectEvent(onOpenReference);

	// biome-ignore lint/correctness/useExhaustiveDependencies: the editor owns its text after the first render
	useEffect(() => {
		const codeMode = [
			lineNumbers(),
			foldGutter({ markerDOM: foldMark }),
			codeFileTheme,
			codeOnlyTheme,
			linkHint,
			formulaTooltip(renderedBlocks),
		];
		const view = new EditorView({
			parent: container.current ?? undefined,
			doc: initialText,
			extensions: [
				vimKeys({ movesByShownLine: !isCodeOnly, newline }),
				editingState,
				isCodeOnly
					? codeMode
					: [moduleFolds, livePreview(renderedBlocks, openReference)],
				editorTheme,
				markdown({
					completeHTMLTags: false,
					addKeymap: false,
					extensions: [GFM, mdxSyntax],
				}),
				indentUnit.of("    "),
				history(),
				closeBrackets(),
				completions(reportProblem, (tag) => setOpenCode({ tag })),
				paperHint,
				problems,
				noTagHelp,
				codeColors,
				languageActions,
				openComponent.of((folder) =>
					setOpenCode({ tag: tagOf(folder), isLoose: true }),
				),
				closePostTags,
				linkedTags,
				wrapSelection,
				mdxComments,
				followLinks,
				followAnchors,
				dropCursor(),
				placeholder(
					"Write here. Type < for a component, [[ for a link, \\cite{ for a paper.",
				),
				keymap.of([
					{ key: "Mod-b", run: toggleStars(2) },
					{ key: "Mod-i", run: toggleStars(1) },
					{ key: "Mod-k", run: insertLink },
					{ key: "Mod-l", run: toggleTask },
					...closeBracketsKeymap,
					...completionKeymap,
					...historyKeymap,
					...foldKeymap,
					{ key: "Enter", run: endMarkup },
					{ key: "Enter", run: continueAfterTag },
					{ key: "Enter", run: continueMarkup },
					{ key: "Enter", run: insertNewlineKeepIndent },
					{ key: "Backspace", run: deleteMarkupBackward },
					...defaultKeymap,
					{ key: "Tab", run: acceptCompletion },
					indentWithTab,
				]),
				EditorView.lineWrapping,
				EditorView.scrollMargins.of(({ scrollDOM }) => {
					const { top } = scrollDOM.getBoundingClientRect();
					const covered = Math.max(0, BAR_HEIGHT_PX - top);

					return { top: Math.min(covered, BAR_HEIGHT_PX) };
				}),
				EditorView.contentAttributes.of({
					"aria-label": "post",
					spellcheck: String(!isCodeOnly),
				}),
				EditorView.updateListener.of(({ docChanged, state, view }) => {
					if (!docChanged) return;

					reportChange(state.doc.toString());
					startTagHelp(view);
				}),
				EditorView.domEventHandlers({
					paste: ({ clipboardData }, view) =>
						addImages(clipboardData, view, view.state.selection.main.head) ||
						pastePaper(
							view,
							clipboardData?.getData("text/plain") ?? "",
							reportProblem,
						),
					drop: (event, view) =>
						addImages(
							event.dataTransfer,
							view,
							view.posAtCoords(event) ?? view.state.doc.length,
						),
				}),
			],
		});
		editor.current = view;
		fetchSyntax().catch(() => {});
		startTagHelp(view);
		if (!isCodeOnly) foldModuleCode(view);

		if (place.cursor !== null) {
			const anchor = positionAfter(initialText, place.cursor);
			view.dispatch({ selection: { anchor } });
			view.focus();
		}
		if (place.top !== null) {
			const top = positionAfter(initialText, place.top);
			const margins = { y: "start", yMargin: BAR_HEIGHT_PX } as const;
			view.dispatch({ effects: EditorView.scrollIntoView(top, margins) });
		}

		return () => view.destroy();
	}, []);

	const codeBlock =
		openCode &&
		(blocks.find(({ element }) => element === openCode.element) ??
			blocks.find(({ source }) =>
				new RegExp(`^<${openCode.tag}\\b`).test(source),
			));

	return (
		<>
			<div ref={container} />
			{blocks.map(({ id, element, source, isInline, edit }) =>
				createPortal(
					<MdxBlock
						source={source}
						isInline={isInline}
						edit={edit}
						isCodeOpen={codeBlock?.id === id}
						onCode={(tag) => setOpenCode(tag ? { tag, element } : null)}
						onResize={measure}
					/>,
					element,
					id,
				),
			)}
			{openCode && (codeBlock?.isInline ?? openCode.isLoose) && (
				<div className="sticky bottom-3 z-10">
					<ComponentEditor
						tag={openCode.tag}
						onClose={() => setOpenCode(null)}
					/>
				</div>
			)}
		</>
	);
}
