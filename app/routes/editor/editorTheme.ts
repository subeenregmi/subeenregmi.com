import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import FoldedUrl from "@/assets/dropdown.svg";
import UnfoldedUrl from "@/assets/dropdown-open.svg";
import MarkerUrl from "@/assets/marker.svg";

export const BAR_HEIGHT_PX = 48;
export const LIST_ITEM_PADDING_PX = 2;

const highlightStyle = HighlightStyle.define([
	{ tag: tags.strong, fontWeight: "700" },
	{ tag: tags.emphasis, fontStyle: "italic" },
	{ tag: tags.strikethrough, textDecoration: "line-through" },
	{
		tag: [tags.processingInstruction, tags.comment, tags.labelName],
		color: "var(--color-ink-muted)",
	},
	{
		tag: tags.url,
		color: "var(--color-ink-muted)",
		textDecoration: "underline",
		textUnderlineOffset: "2.5px",
	},
	{
		tag: [tags.keyword, tags.tagName, tags.modifier],
		color: "var(--color-sred)",
	},
	{ tag: [tags.string, tags.attributeValue], color: "var(--color-sgreen)" },
	{
		tag: [
			tags.function(tags.variableName),
			tags.propertyName,
			tags.attributeName,
		],
		color: "var(--color-sblue)",
	},
	{
		tag: [tags.number, tags.bool, tags.typeName, tags.className],
		color: "var(--color-spurple)",
	},
]);

const theme = EditorView.theme({
	"&.cm-focused": { outline: "none" },
	".cm-scroller": {
		fontFamily: "inherit",
		lineHeight: "inherit",
		overflow: "visible",
	},
	".cm-content": {
		minWidth: "0",
		padding: "0 0 30vh",
		caretColor: "var(--color-ink)",
	},
	".cm-lineWrapping": { whiteSpace: "pre-wrap" },
	".cm-line": { padding: "0" },
	".cm-placeholder": { color: "var(--color-ink-muted)" },
	"@keyframes cm-show": { to: { opacity: "1" } },
	"&.cm-unmeasured .cm-content": {
		opacity: "0",
		animation: "cm-show 0s 1s forwards",
	},
	".cm-rendered": {
		pointerEvents: "none",
		whiteSpace: "normal",
		wordBreak: "normal",
		overflowWrap: "normal",
	},
	".cm-rendered > *": { pointerEvents: "auto" },
	".cm-samples": {
		position: "absolute",
		insetInline: "0",
		top: "0",
		visibility: "hidden",
	},
	".cm-specimens": { height: "0", overflow: "hidden" },
	".cm-cursor": { borderLeftColor: "var(--color-ink)" },
	".cm-selectionLayer": { zIndex: "1 !important", pointerEvents: "none" },
	".cm-selectionLayer .cm-selectionBackground": {
		background:
			"color-mix(in srgb, var(--color-sblue) 30%, transparent) !important",
	},
	".cm-vimCursorLayer .cm-fat-cursor": {
		background: "var(--color-ink) !important",
		color: "var(--color-page) !important",
	},
	"&:not(.cm-focused) .cm-vimCursorLayer": { display: "none" },
	".cm-searchMatch": { backgroundColor: "var(--color-surface-3) !important" },
	".cm-vim-panel": { padding: "0.25rem 1rem", fontFamily: "var(--font-code)" },
	".cm-dropCursor": { borderLeftColor: "var(--color-ink)" },
	".cm-link": {
		color: "var(--color-ink-muted)",
		textDecoration: "underline",
		textUnderlineOffset: "2.5px",
		transition: "color 150ms linear",
	},
	".cm-link-rendered, .cm-line cite > a, .cm-line sup > a": {
		color: "var(--color-ink-muted)",
		cursor: "pointer",
		transition: "color 150ms linear",
	},
	".cm-link-rendered:hover, .cm-line cite > a:hover, .cm-line sup > a:hover": {
		color: "var(--color-ink-soft)",
	},
	".cm-quote-first": { paddingTop: "0.5rem" },
	".cm-quote-last": { paddingBottom: "0.5rem" },
	".cm-list-item": { paddingBlock: `${LIST_ITEM_PADDING_PX}px` },
	".cm-task-done": {
		color: "var(--color-ink-muted)",
		textDecoration: "line-through",
	},
	".cm-widgetBuffer": { verticalAlign: "top" },
	".cm-quote": {
		paddingInline: "1rem",
		borderLeft: "2px solid",
		backgroundColor: "var(--color-surface-1)",
		fontStyle: "italic",
	},
	".cm-inline-source": {
		fontFamily: "var(--font-code)",
		fontSize: "1rem",
		fontWeight: "300",
	},
	".cm-source": {
		padding: "0 1rem",
		backgroundColor: "var(--color-code)",
		fontFamily: "var(--font-code)",
		fontSize: "1rem",
		fontWeight: "300",
		lineHeight: "1.55",
	},
	".cm-module-code": {
		position: "relative",
		paddingLeft: "1.25rem",
		fontFamily: "var(--font-code)",
		fontSize: "1rem",
		fontWeight: "300",
		lineHeight: "1.55",
	},
	".cm-module-code > .cm-fold-mark": { position: "absolute", left: "0" },
	".cm-foldGutter .cm-gutterElement": { paddingRight: "0.375rem" },
	".cm-fold-mark": {
		height: "1lh",
		width: "1rem",
		background: `url("${UnfoldedUrl}") no-repeat center`,
		cursor: "pointer",
	},
	".cm-fold-mark[aria-expanded=false]": {
		backgroundImage: `url("${FoldedUrl}")`,
	},
	".cm-foldPlaceholder": {
		margin: "0",
		padding: "0 0.25rem",
		border: "none",
		borderRadius: "4px",
		backgroundColor: "var(--color-surface-2)",
		color: "var(--color-ink-soft)",
	},
	".cm-list-bullet, .cm-list-number": {
		display: "inline-block",
		width: "1.6rem",
		marginLeft: "-1.6rem",
	},
	".cm-list-checkbox": {
		display: "inline-block",
		width: "calc(1em + 0.5rem)",
		marginLeft: "calc(-1em - 0.5rem)",
	},
	".cm-list-checkbox > input": { marginLeft: "0" },
	".cm-list-bullet::before": { content: `url("${MarkerUrl}")` },
	".cm-list-number": {
		color: "var(--color-ink-muted)",
		fontFamily: "var(--font-sister)",
		fontSize: "0.95em",
		fontWeight: "700",
	},
	".cm-panels": {
		borderColor: "var(--color-line)",
		backgroundColor: "var(--color-surface-1)",
		color: "var(--color-ink)",
		fontFamily: "var(--font-code)",
		fontSize: "0.875rem",
	},
	".cm-selectionMatch": { backgroundColor: "var(--color-surface-2)" },
	"& .references > li, & [data-footnotes] li, & figcaption": {
		cursor: "pointer",
	},
	".cm-hint": {
		padding: "0.25rem 0.5rem",
		fontSize: "0.875rem",
		whiteSpace: "pre-line",
	},
	".cm-lsp-documentation": {
		maxWidth: "36rem",
		maxHeight: "16rem",
		overflow: "auto",
		padding: "0.375rem 0.625rem",
		fontFamily: "var(--font-code)",
		fontSize: "0.8125rem",
		lineHeight: "1.5",
		whiteSpace: "normal",
	},
	".cm-lsp-documentation p": { margin: "0.25rem 0" },
	".cm-lsp-documentation pre": {
		margin: "0",
		padding: "0",
		border: "none",
		fontSize: "inherit",
		whiteSpace: "pre-wrap",
	},
	".cm-color": {
		display: "inline-block",
		width: "0.7rem",
		height: "0.7rem",
		marginRight: "0.375rem",
		border: "1px solid var(--color-ink-muted)",
		borderRadius: "2px",
		verticalAlign: "-0.05rem",
	},
	".cm-kind": {
		display: "inline-block",
		width: "0.7rem",
		marginRight: "0.375rem",
		color: "var(--color-ink-muted)",
		textAlign: "center",
	},
	".cm-formula": { padding: "0.5rem 1rem" },
	".cm-completionInfo img": { maxWidth: "12rem", maxHeight: "8rem" },
	".cm-tooltip": {
		border: "1px solid var(--color-line)",
		borderRadius: "6px",
		backgroundColor: "var(--color-surface-1)",
		color: "var(--color-ink)",
	},
	".cm-tooltip.cm-tooltip-autocomplete > ul": {
		fontFamily: "var(--font-code)",
		fontSize: "0.875rem",
	},
	".cm-tooltip-autocomplete > ul > li[aria-selected]": {
		backgroundColor: "var(--color-surface-3)",
		color: "var(--color-ink)",
	},
});

export const codeOnlyTheme = EditorView.theme({
	".cm-content": {
		fontFamily: "var(--font-code)",
		fontSize: "1rem",
		fontWeight: "300",
		lineHeight: "1.55",
	},
});

export const codeFileTheme = EditorView.theme({
	".cm-content": {
		padding: "0.75rem 1rem 0.75rem 0",
		fontSize: "0.9375rem",
	},
	".cm-gutters": {
		border: "none",
		backgroundColor: "var(--color-code)",
		color: "var(--color-ink-muted)",
		fontFamily: "var(--font-code)",
		fontSize: "0.9375rem",
		fontWeight: "300",
		lineHeight: "1.55",
	},
	".cm-lineNumbers .cm-gutterElement": { padding: "0 1rem 0 0.75rem" },
	"&.cm-focused .cm-matchingBracket": {
		backgroundColor: "var(--color-surface-3)",
	},
});

export const codePanelTheme = [
	codeFileTheme,
	EditorView.theme({
		"&": { maxHeight: "60vh" },
		".cm-scroller": { overflow: "auto" },
	}),
];

export const editorTheme = [theme, syntaxHighlighting(highlightStyle)];
