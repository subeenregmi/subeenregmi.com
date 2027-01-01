import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC_FOLDER = "public";
const OPEN_PATH_PATTERN = /["'`](\.{0,2}\/[^"'`\s]*)$/;
const FILE_PATTERN = /(["'`])(\/[^"'`\s]*\.\w+)\1/g;
const IMAGE_PATTERN = /\.(?:avif|gif|jpe?g|png|svg|webp)$/;
const FILE = 17;
const FOLDER = 19;
const WARNING = 2;

interface Position {
	line: number;
	character: number;
}

export function suggestFiles(
	uri: string,
	text: string,
	{ line, character }: Position,
) {
	const before = (text.split("\n")[line] ?? "").slice(0, character);
	const [, path] = before.match(OPEN_PATH_PATTERN) ?? [];
	if (path === undefined) return null;

	const nameStart = path.lastIndexOf("/") + 1;
	const isPublic = path.startsWith("/");
	const root = isPublic ? PUBLIC_FOLDER : dirname(fileURLToPath(uri));
	const folder = join(root, path.slice(0, nameStart));
	if (!existsSync(folder)) return null;

	const start = { line, character: character - path.length + nameStart };
	const range = { start, end: { line, character } };
	const items = readdirSync(folder, { withFileTypes: true })
		.filter(({ name }) => !name.startsWith("."))
		.map((entry) => {
			const { name } = entry;
			const isFolder = entry.isDirectory();
			const isImage = isPublic && IMAGE_PATTERN.test(name);

			return {
				label: name,
				kind: isFolder ? FOLDER : FILE,
				textEdit: { range, newText: isFolder ? `${name}/` : name },
				documentation: isImage
					? {
							kind: "markdown",
							value: `![](${path.slice(0, nameStart)}${name})`,
						}
					: undefined,
			};
		});

	return { isIncomplete: false, items };
}

export const missingFiles = (text: string) =>
	text.split("\n").flatMap((lineText, line) =>
		[...lineText.matchAll(FILE_PATTERN)]
			.filter(([, , path]) => !existsSync(join(PUBLIC_FOLDER, path)))
			.map(({ 2: path, index }) => ({
				message: `there is no file ${PUBLIC_FOLDER}${path}`,
				severity: WARNING,
				range: {
					start: { line, character: index + 1 },
					end: { line, character: index + 1 + path.length },
				},
			})),
	);
