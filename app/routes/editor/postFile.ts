import type { Post } from "./posts.server";

export const METADATA_END_PATTERN = /^\}/m;
const HIDDEN_LINE = "    hidden: true,\n";
const HIDDEN_PATTERN = /^\s*hidden:.*\n/m;
const LAST_VALUE_PATTERN = /([^\s,{])(\s*)$/;
const DATE_PATTERN = /^(\s*date:\s*)new Date\(.*\)/m;
const TITLE_PATTERN = /^(\s*title:\s*)(["'])((?:\\.|(?!\2).)*)\2/m;
const DESCRIPTION_PATTERN = /^(\s*description:\s*)(["'])((?:\\.|(?!\2).)*)\2/m;

const quoted = (text: string) => `'${text.replaceAll(/[\\']/g, "\\$&")}'`;

function dateCode(date: string) {
	const day = new Date(date);
	const parts = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];

	return `new Date(Date.UTC(${parts.join(", ")}))`;
}

export const titleIn = (text: string) =>
	text.match(TITLE_PATTERN)?.[3].replaceAll(/\\(.)/g, "$1");

export function withMetadata(
	text: string,
	{ title, description, date, hidden }: Partial<Post>,
) {
	const end = text.search(METADATA_END_PATTERN);
	let metadata = text.slice(0, end);

	const replace = (pattern: RegExp, code: string) => {
		metadata = metadata.replace(pattern, (_, name) => `${name}${code}`);
	};

	if (title !== undefined) replace(TITLE_PATTERN, quoted(title));
	if (description !== undefined) {
		replace(DESCRIPTION_PATTERN, quoted(description));
	}
	if (date !== undefined) replace(DATE_PATTERN, dateCode(date));
	if (hidden !== undefined) {
		metadata = metadata.replace(HIDDEN_PATTERN, "");
	}
	if (hidden) {
		metadata = `${metadata.replace(LAST_VALUE_PATTERN, "$1,$2")}${HIDDEN_LINE}`;
	}

	return `${metadata}${text.slice(end)}`;
}

export function postFile(
	{ title, description, date, hidden }: Post,
	text: string,
) {
	return `export const metadata = {
    title: ${quoted(title)},
    description: ${quoted(description)},
    date: ${dateCode(date)},
${hidden ? HIDDEN_LINE : ""}}

${text.trim()}
`;
}
