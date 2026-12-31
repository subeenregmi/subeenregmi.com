function applyTheme() {
	const isSystemLight = matchMedia("(prefers-color-scheme: light)").matches;
	const systemTheme = isSystemLight ? "light" : "dark";

	document.documentElement.dataset.theme =
		localStorage.getItem("theme") ?? systemTheme;
}

applyTheme();
