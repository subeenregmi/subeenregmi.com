import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import { ConfigurationHandler } from "mathjax-full/js/input/tex/Configuration.js";
import { MapHandler } from "mathjax-full/js/input/tex/MapHandler.js";
import { bundledLanguagesInfo } from "shiki";
import { consoleLanguage } from "../../../highlighting.ts";

const COMMAND_NAME_PATTERN = /^\\?([A-Za-z]+)$/;

type SymbolEntries = Iterable<[string, { char?: string }]>;

function symbolsOf(kind: "macro" | "environment") {
	const mapNames = AllPackages.flatMap(
		(name) => ConfigurationHandler.get(name)?.handler[kind] ?? [],
	);

	return mapNames.flatMap((name) => {
		const { map = [] } = (MapHandler.getMap(name) ?? {}) as unknown as {
			map?: SymbolEntries;
		};

		return [...map];
	});
}

const symbolsByCommand = new Map(
	symbolsOf("macro").flatMap(([key, { char }]) => {
		const name = key.match(COMMAND_NAME_PATTERN)?.[1];

		return name ? [[name, char] as const] : [];
	}),
);

const syntax = {
	commands: [...symbolsByCommand].map(([name, symbol]) => ({ name, symbol })),
	environments: symbolsOf("environment").map(([name]) => name),
	languages: [
		{ label: consoleLanguage.name, detail: "Terminal" },
		...bundledLanguagesInfo.flatMap(({ id, name, aliases = [] }) =>
			[id, ...aliases].map((label) => ({ label, detail: name })),
		),
	],
};

export const loader = () => syntax;
