import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spellCheckDocument, suggestionsForWord } from "cspell-lib";
import type { Route } from "./+types/spelling";
import { refusal } from "./posts.server";

const WORDS_FILE = "blogs/words.txt";
const WORD_PATTERN = /^[\p{L}\p{M}'’-]{1,60}$/u;
const MAX_SUGGESTIONS = 4;
const TEXT = { languageId: "plaintext", locale: "en-GB" };
const SETTINGS = {
	import: ["@cspell/dict-en-gb/cspell-ext.json"],
	suggestWords: ["abit->a bit"],
};

export interface Misspelling {
	from: number;
	to: number;
	suggestions: string[];
}

const knownSuggestions = new Map<string, Promise<string[]>>();

const readWords = () =>
	existsSync(WORDS_FILE)
		? readFileSync(WORDS_FILE, "utf8").split("\n").filter(Boolean)
		: [];

function saveWord(word: string) {
	if (!WORD_PATTERN.test(word)) throw refusal("that is not a word", 400);

	const words = [...new Set([...readWords(), word])];
	words.sort((one, other) => one.localeCompare(other));
	writeFileSync(WORDS_FILE, `${words.join("\n")}\n`);
	return { word };
}

async function suggestionsFor(word: string) {
	const { suggestions } = await suggestionsForWord(
		word,
		{ ...TEXT, numSuggestions: MAX_SUGGESTIONS, includeTies: false },
		SETTINGS,
	);

	return suggestions.map(
		({ word, wordAdjustedToMatchCase }) => wordAdjustedToMatchCase ?? word,
	);
}

export async function action({ request }: Route.ActionArgs) {
	const text = await request.text();
	if (request.method === "PUT") return saveWord(text);

	const { issues } = await spellCheckDocument(
		{ uri: "file:///post.txt", text, ...TEXT },
		{ generateSuggestions: false, noConfigSearch: true },
		{ ...SETTINGS, words: readWords() },
	);

	const misspellings = issues.map(
		async ({ text: word, offset }): Promise<Misspelling> => {
			const suggestions = knownSuggestions.get(word) ?? suggestionsFor(word);
			knownSuggestions.set(word, suggestions);
			suggestions.catch(() => knownSuggestions.delete(word));

			return {
				from: offset,
				to: offset + word.length,
				suggestions: await suggestions,
			};
		},
	);
	return Promise.all(misspellings);
}
