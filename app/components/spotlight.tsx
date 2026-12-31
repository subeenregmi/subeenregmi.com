import { type PropsWithChildren, useEffect, useRef } from "react";

interface SpotlightContainerProps {
	className?: string;
}

const LIGHT_RADIUS = 150;
const FADE_MS = 80;
const SETTLED_DIFFERENCE = 0.005;

export default function SpotlightContainer({
	children,
	className,
}: PropsWithChildren<SpotlightContainerProps>) {
	const containerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		// Touch devices have no cursor to follow, and tapping makes iOS emit a
		// synthetic mousemove that would dim every item away from the tap. Leave
		// the resting intensity from app.css in place instead.
		if (window.matchMedia("(hover: none)").matches) return;

		const items = Array.from(
			containerRef.current?.querySelectorAll<HTMLElement>(".spotlight-item") ??
				[],
		);
		const intensities = items.map(() => 0);
		let mouse: { x: number; y: number } | null = null;
		let lastFrameTime = 0;
		let frameRequest = 0;

		function targetIntensity(item: HTMLElement) {
			if (!mouse) return 0;

			const { left, right, top, bottom } = item.getBoundingClientRect();
			const distanceX = Math.max(left - mouse.x, 0, mouse.x - right);
			const distanceY = Math.max(top - mouse.y, 0, mouse.y - bottom);
			const distance = Math.hypot(distanceX, distanceY);

			return Math.max(0, 1 - distance / LIGHT_RADIUS) ** 2;
		}

		function drawFrame(now: number) {
			const targets = items.map(targetIntensity);
			const elapsed = Math.max(0, now - lastFrameTime);
			const progress = 1 - Math.exp(-elapsed / FADE_MS);
			lastFrameTime = now;

			items.forEach((item, i) => {
				const difference = targets[i] - intensities[i];
				const isSettled = Math.abs(difference) < SETTLED_DIFFERENCE;

				intensities[i] = isSettled
					? targets[i]
					: intensities[i] + difference * progress;
				item.style.setProperty("--spotlight-intensity", `${intensities[i]}`);
			});

			const isLightSettled = intensities.every(
				(intensity, i) => intensity === targets[i],
			);

			frameRequest = isLightSettled ? 0 : requestAnimationFrame(drawFrame);
		}

		function startFade() {
			if (frameRequest) return;

			lastFrameTime = performance.now();
			frameRequest = requestAnimationFrame(drawFrame);
		}

		function followMouse(event: MouseEvent) {
			mouse = { x: event.clientX, y: event.clientY };
			startFade();
		}

		function turnOff() {
			mouse = null;
			startFade();
		}

		const page = document.documentElement;
		page.addEventListener("mousemove", followMouse);
		page.addEventListener("mouseleave", turnOff);
		window.addEventListener("scroll", startFade, { passive: true });

		return () => {
			cancelAnimationFrame(frameRequest);
			page.removeEventListener("mousemove", followMouse);
			page.removeEventListener("mouseleave", turnOff);
			window.removeEventListener("scroll", startFade);
		};
	}, []);

	return (
		<div ref={containerRef} className={className}>
			{children}
		</div>
	);
}
