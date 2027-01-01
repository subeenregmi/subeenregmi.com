import { bundledLanguages, getSingletonHighlighter } from "shiki";
import { codeTheme, consoleLanguage } from "../../../highlighting.ts";
import type { Route } from "./+types/highlight";

export interface ColoredText {
	from: number;
	to: number;
	color: string;
}

export async function action({
	request,
}: Route.ActionArgs): Promise<ColoredText[]> {
	const { language, code } = await request.json();
	const isOwn = language === consoleLanguage.name;
	const isKnown = isOwn || Object.hasOwn(bundledLanguages, language);
	if (!isKnown) return [];

	const highlighter = await getSingletonHighlighter({
		themes: [codeTheme],
		langs: [isOwn ? consoleLanguage : language],
	});
	const { tokens } = highlighter.codeToTokens(code, {
		lang: language,
		theme: codeTheme.name,
	});

	return tokens.flat().map(({ offset, content, color = "" }) => ({
		from: offset,
		to: offset + content.length,
		color,
	}));
}
