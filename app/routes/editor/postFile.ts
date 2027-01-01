import type { Post } from "./posts.server";

export const HIDDEN_LINE = "    hidden: true,\n";

const quoted = (text: string) => `'${text.replaceAll(/[\\']/g, "\\$&")}'`;

export function postFile(
	{ title, description, date, hidden }: Post,
	text: string,
) {
	const day = new Date(date);
	const dayParts = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];

	return `export const metadata = {
    title: ${quoted(title)},
    description: ${quoted(description)},
    date: new Date(Date.UTC(${dayParts.join(", ")})),
${hidden ? HIDDEN_LINE : ""}}

${text.trim()}
`;
}
