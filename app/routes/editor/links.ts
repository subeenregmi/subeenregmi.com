import type { EditorState } from "@codemirror/state";
import { EditorView, hoverTooltip, ViewPlugin } from "@codemirror/view";
import { highlight, prefersStillness } from "@/components/jump";
import { closestNode } from "./closestNode";
import { BAR_HEIGHT_PX } from "./editorTheme";
import { FOOTNOTE_MARK_ID, footnotesOf } from "./footnotes";
import { headings } from "./headings";

const GLIDE_MS = 600;

function linkAt(state: EditorState, position: number) {
	const node = closestNode(state, position, 1, ["Link", "URL"]);
	const url = node?.name === "URL" ? node : node?.getChild("URL");
	if (!node || !url) return null;

	return {
		from: node.from,
		to: node.to,
		url: state.sliceDoc(url.from, url.to),
	};
}

function clickedUrl(event: MouseEvent, view: EditorView) {
	const { target, button, metaKey, ctrlKey } = event;

	const isRendered =
		target instanceof Element && target.closest(".cm-link-rendered");
	const isFollowed = button === 0 && (isRendered || metaKey || ctrlKey);
	if (!isFollowed) return null;

	const position = view.posAtCoords(event);
	if (position === null) return null;

	return linkAt(view.state, position)?.url ?? null;
}

const nextFrame = () =>
	new Promise<number>((resolve) => requestAnimationFrame(resolve));

async function glideTo(targetTop: () => number) {
	const start = window.scrollY;
	const startTime = await nextFrame();
	const duration = prefersStillness() ? 0 : GLIDE_MS;

	for (let time = startTime; time < startTime + duration; ) {
		const progress = (time - startTime) / duration;
		const eased = 1 - (1 - progress) ** 3;
		window.scrollTo(0, start + (targetTop() - start) * eased);
		time = await nextFrame();
	}
	window.scrollTo(0, targetTop());
}

async function jumpToAnchor(view: EditorView, url: string) {
	const id = decodeURIComponent(url.slice(1));
	const shownTarget = () => document.getElementById(id);
	const middle = window.innerHeight / 2;

	const heading = headings(view.state).find((known) => known.id === id);
	const mark = footnotesOf(view.state).marks.find(
		({ label }) => `${FOOTNOTE_MARK_ID}${label}` === id,
	);
	const place = heading ?? mark;

	const drawnTarget = () => {
		const { from, to } = view.viewport;
		const isDrawn = place && place.from >= from && place.from <= to;
		if (!isDrawn) return shownTarget();

		const { node } = view.domAtPos(place.from);
		const element = node instanceof Element ? node : node.parentElement;
		return shownTarget() ?? element?.closest(".cm-line");
	};

	let isGliding = true;
	const glide = glideTo(() => {
		if (place) {
			const { top } = view.lineBlockAt(place.from);
			const offset = heading ? BAR_HEIGHT_PX : middle;
			return window.scrollY + view.documentTop + top - offset;
		}

		const box = shownTarget()?.getBoundingClientRect();
		return box
			? window.scrollY + box.top - middle
			: document.documentElement.scrollHeight;
	});
	glide.then(() => {
		isGliding = false;
	});

	while (isGliding && !drawnTarget()) await nextFrame();
	const target = drawnTarget();
	if (target) highlight(target);
}

function followUrl(view: EditorView, url: string) {
	if (url.startsWith("#")) jumpToAnchor(view, url);
	else window.open(url, "_blank", "noopener");
}

export const followAnchors = ViewPlugin.define((view) => {
	const follow = (event: MouseEvent) => {
		const { target } = event;
		const anchor = target instanceof Element && target.closest("a[href^='#']");
		if (!anchor) return;

		event.preventDefault();
		event.stopPropagation();
		jumpToAnchor(view, anchor.getAttribute("href") ?? "");
	};
	view.contentDOM.addEventListener("click", follow, true);

	return {
		destroy: () => view.contentDOM.removeEventListener("click", follow, true),
	};
});

export const followLinks = EditorView.domEventHandlers({
	mousedown: (event, view) => clickedUrl(event, view) !== null,
	click(event, view) {
		const url = clickedUrl(event, view);
		if (url === null) return false;

		event.preventDefault();
		followUrl(view, url);
		return true;
	},
});

export const linkHint = hoverTooltip(({ state }, position) => {
	const link = linkAt(state, position);
	if (!link) return null;

	return {
		pos: link.from,
		end: link.to,
		above: true,
		create() {
			const dom = document.createElement("div");
			dom.className = "cm-hint";
			dom.textContent = "Cmd or Ctrl + click opens the link";

			return { dom };
		},
	};
});
