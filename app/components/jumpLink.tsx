import type { ComponentProps } from "react";
import { highlight, prefersStillness } from "./jump";
import { StyledLink } from "./links";

const MAX_SCROLL_MS = 1500;

function scrollSmoothlyOnce() {
	const { style } = document.documentElement;
	const reset = () => style.removeProperty("scroll-behavior");

	style.scrollBehavior = "smooth";
	window.addEventListener("scrollend", reset, { once: true });
	setTimeout(reset, MAX_SCROLL_MS);
}

export default function JumpLink(props: ComponentProps<typeof StyledLink>) {
	return (
		<StyledLink
			{...props}
			onClick={({ metaKey, ctrlKey, shiftKey }) => {
				const opensElsewhere = metaKey || ctrlKey || shiftKey;
				const id = decodeURIComponent(props.url.slice(1));
				const target = document.getElementById(id);
				if (!target || opensElsewhere) return;

				if (!prefersStillness()) scrollSmoothlyOnce();
				highlight(target);
			}}
		/>
	);
}
