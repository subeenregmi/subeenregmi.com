import type { MouseEvent } from "react";

const RAY_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

function switchTheme({ currentTarget }: MouseEvent<HTMLButtonElement>) {
	const page = document.documentElement;
	const isLight = page.dataset.theme === "light";

	localStorage.setItem("theme", isLight ? "dark" : "light");

	const canPour =
		"ViewTransition" in window && "types" in ViewTransition.prototype;

	if (!canPour) {
		window.applyTheme?.();
		return;
	}

	const { left, top, width, height } = currentTarget.getBoundingClientRect();
	page.style.setProperty("--toggle-x", `${left + width / 2}px`);
	page.style.setProperty("--toggle-y", `${top + height / 2}px`);

	document.startViewTransition({
		update: () => window.applyTheme?.(),
		types: ["theme"],
	});
}

export default function ThemeToggle() {
	return (
		<button
			type="button"
			aria-label="switch between light and dark mode"
			className="inline-flex items-center justify-center min-h-11 min-w-11 px-2 text-ink-muted hover:text-ink-soft touch:text-ink-soft transition duration-150 ease-linear cursor-pointer"
			onClick={switchTheme}
		>
			<svg
				aria-hidden
				viewBox="0 0 24 24"
				className="size-[1.1em] overflow-visible fill-current stroke-current *:origin-center"
			>
				<mask id="moon-shadow">
					<rect width="24" height="24" fill="white" stroke="none" />
					<circle
						cx="17"
						cy="7.5"
						r="7.5"
						fill="black"
						stroke="none"
						className="morph motion-safe:delay-100 motion-safe:dark:delay-0 dark:translate-x-[11px] dark:-translate-y-[11px]"
					/>
				</mask>
				<g mask="url(#moon-shadow)">
					<circle
						cx="12"
						cy="12"
						r="9.5"
						stroke="none"
						className="morph origin-center dark:scale-50"
					/>
				</g>
				<g
					strokeWidth="2"
					strokeLinecap="round"
					className="morph scale-0 rotate-90 opacity-0 motion-safe:dark:delay-100 dark:scale-100 dark:rotate-0 dark:opacity-100"
				>
					{RAY_ANGLES.map((angle) => (
						<path
							key={angle}
							d="M12 1.5v2"
							transform={`rotate(${angle} 12 12)`}
						/>
					))}
				</g>
			</svg>
		</button>
	);
}
