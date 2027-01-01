import { autocompletion, snippetCompletion } from "@codemirror/autocomplete";
import { StreamLanguage } from "@codemirror/language";

const ENTRY_FIELDS: Record<string, string> = {
	article: "author title journal year doi",
	book: "author title publisher year",
	booklet: "author title howpublished year",
	dataset: "author title publisher year url",
	incollection: "author title booktitle publisher year",
	inproceedings: "author title booktitle year doi",
	manual: "title organization year url",
	mastersthesis: "author title school year url",
	misc: "author title howpublished year url",
	online: "author title year url",
	patent: "author title number year url",
	phdthesis: "author title school year url",
	software: "author title version year url",
	standard: "title organization number year url",
	techreport: "author title institution number year url",
	unpublished: "author title note year",
	video: "author title year url",
};

const templates = Object.entries(ENTRY_FIELDS).map(([type, fields]) => {
	const lines = fields.split(" ").map((field) => `  ${field} = {#{}}`);
	const template = `@${type}{#{key},\n${lines.join(",\n")}\n}\n`;

	return snippetCompletion(template, { label: `@${type}`, detail: fields });
});

export const entryTemplates = autocompletion({
	icons: false,
	override: [
		(context) => {
			const typed = context.matchBefore(/^@\w*$/);

			return (
				typed && { from: typed.from, options: templates, validFor: /^@\w*$/ }
			);
		},
	],
});

export const bibtexLanguage = StreamLanguage.define({
	token(stream) {
		if (stream.match(/^@\w+/)) return "keyword";

		if (stream.match(/^[\w-]+(?=\s*=)/)) return "propertyName";

		stream.next();
		stream.eatWhile(/[^@\s]/);
		stream.eatSpace();
		return null;
	},
});
