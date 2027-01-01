const HIGHLIGHT_MS = 2600;

export const prefersStillness = () =>
	matchMedia("(prefers-reduced-motion: reduce)").matches;

export function highlight(target: Element) {
	const whole = { clipPath: "inset(0 0 0 0 round 6px)" };
	const start = prefersStillness()
		? { ...whole, opacity: 0 }
		: { clipPath: "inset(0 100% 0 0 round 6px)", opacity: 1 };

	const sweep = () =>
		target.animate(
			[
				{ ...start, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
				{ ...whole, opacity: 1, offset: 0.28 },
				{ ...whole, opacity: 1, offset: 0.6, easing: "ease-in-out" },
				{ ...whole, opacity: 0 },
			],
			{ duration: HIGHLIGHT_MS, pseudoElement: "::after" },
		);

	const arrival = new IntersectionObserver(([{ isIntersecting }]) => {
		if (!isIntersecting) return;

		arrival.disconnect();
		sweep();
	});
	arrival.observe(target);
}
