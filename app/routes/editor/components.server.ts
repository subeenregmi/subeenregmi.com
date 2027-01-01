import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseSync } from "vite";
import { refusal } from "./posts.server";

const NAME_PATTERN = /^[a-z][A-Za-z0-9]*$/;

function componentPath(name: string) {
	if (NAME_PATTERN.test(name)) return `app/components/blog/${name}/index.tsx`;

	throw refusal("a component name can hold only letters and numbers", 400);
}

const revisionOf = (code: string) =>
	createHash("sha256").update(code).digest("hex");

export function readComponent(name: string) {
	const path = componentPath(name);
	if (!existsSync(path)) throw refusal(`there is no component ${name}`, 404);

	const code = readFileSync(path, "utf8");
	return { code, revision: revisionOf(code) };
}

export function newComponent(name: string) {
	const path = componentPath(name);
	if (existsSync(path)) throw refusal(`there is already a component ${name}`);

	const tag = name.charAt(0).toUpperCase() + name.slice(1);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(
		path,
		`interface ${tag}Props {
	/** The words in the box. */
	text?: string;
}

/** A box with words. Write here what ${tag} shows. */
export default function ${tag}({ text = "${tag}" }: ${tag}Props) {
	return (
		<div className="my-6 rounded-lg border border-line p-4 text-center">
			{text}
		</div>
	);
}
`,
	);

	return readComponent(name);
}

function checkCode(path: string, code: string) {
	const { errors, module } = parseSync(path, code);
	const [error] = errors;
	if (error) {
		const line = code.slice(0, error.labels[0]?.start).split("\n").length;
		throw refusal(`line ${line}: ${error.message}`);
	}

	const hasDefault = module.staticExports.some(({ entries }) =>
		entries.some(({ exportName }) => exportName.kind === "Default"),
	);
	if (!hasDefault) throw refusal("the component needs an export default");
}

export function saveComponent(name: string, code: string, revision: string) {
	if (readComponent(name).revision !== revision) {
		throw refusal("the file changed on disk, close the code and open it again");
	}

	const path = componentPath(name);
	checkCode(path, code);

	writeFileSync(path, code);
	return { revision: revisionOf(code) };
}
