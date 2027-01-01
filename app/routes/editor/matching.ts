const WORD_START_PATTERN = /^.|[A-Z]|(?<=[^A-Za-z])[a-z]/g;

function lettersFrom(label: string, start: number, typed: string) {
	const letters: number[] = [];

	for (let at = start; at < label.length; at++) {
		if (letters.length === typed.length) break;
		if (label[at].toLowerCase() === typed[letters.length]) letters.push(at);
	}

	const isMatch = letters.length === typed.length && letters[0] === start;
	return isMatch ? letters : null;
}

export function matchedLetters(label: string, word: string) {
	if (word === "") return [];

	const typed = word.toLowerCase();
	for (const { index } of label.matchAll(WORD_START_PATTERN)) {
		const letters = lettersFrom(label, index, typed);
		if (letters) return letters;
	}

	return null;
}
