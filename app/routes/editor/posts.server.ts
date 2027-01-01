import type { BlogMetadata } from "*.mdx";
import { createHash } from "node:crypto";
import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { basename, extname } from "node:path";
import { createProcessor, evaluate } from "@mdx-js/mdx";
import * as jsxRuntime from "react/jsx-runtime";
import { libraryOf } from "../../../citations.ts";
import { mdxOptions } from "../../../mdxOptions.ts";
import { METADATA_PATTERN } from "../../../publishedPosts.ts";
import { unwrapProse, wrapProse } from "./prose.server.ts";
import { slugOf } from "./slug.ts";

export interface Post {
	uri: string;
	title: string;
	description: string;
	date: string;
	hidden: boolean;
	body: string;
}

export interface SavedPost {
	uri: string;
	revision: string;
}

export interface OpenPost {
	post: Post;
	saved: SavedPost | null;
}

const IMAGE_EXTENSIONS = [
	".avif",
	".gif",
	".jpeg",
	".jpg",
	".png",
	".svg",
	".webp",
];
const URI_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HIDDEN_LINE = "    hidden: true,\n";

const mdxProcessor = createProcessor(mdxOptions);

export const refusal = (message: string, status = 409) =>
	Response.json({ message }, { status });

export function postPath(uri: string) {
	if (URI_PATTERN.test(uri)) return `blogs/${uri}.mdx`;

	throw refusal("the URL can hold only a-z, 0-9 and single hyphens", 400);
}

function readPostOrFail(uri: string) {
	const path = postPath(uri);
	if (!existsSync(path)) throw refusal("there is no post with this URL", 404);

	const text = readFileSync(path, "utf8");
	const revision = createHash("sha256").update(text).digest("hex");
	return { text, revision };
}

async function parseMdxOrFail(body: string, path: string) {
	try {
		await mdxProcessor.process({ value: body, path });

		return mdxProcessor.parse(body);
	} catch (error) {
		const { line, reason } = error as { line: number; reason: string };

		throw refusal(`line ${line}: ${reason}`);
	}
}

const dayOf = (date: Date) => date.toISOString().slice(0, "yyyy-mm-dd".length);

export const newPost = (): OpenPost => ({
	post: {
		uri: "",
		title: "",
		description: "",
		date: dayOf(new Date()),
		hidden: false,
		body: "",
	},
	saved: null,
});

export async function openPost(uri: string): Promise<OpenPost> {
	const { text, revision } = readPostOrFail(uri);
	const [header = ""] = text.match(METADATA_PATTERN) ?? [];
	const { metadata } = await evaluate(header, jsxRuntime);
	const { title, description, date, hidden = false } = metadata as BlogMetadata;

	const source = text.replace(header, "").trimEnd();
	const body = unwrapProse(source, await parseMdxOrFail(source, postPath(uri)));

	return {
		post: { uri, title, description, date: dayOf(date), hidden, body },
		saved: { uri, revision },
	};
}

const quoted = (text: string) => `'${text.replaceAll(/[\\']/g, "\\$&")}'`;

export async function savePost(
	{ uri, title, description, date, hidden, body }: Post,
	saved: SavedPost | null,
): Promise<SavedPost> {
	const path = postPath(uri);
	const savedPath = postPath(saved?.uri ?? uri);
	const tree = await parseMdxOrFail(body, savedPath);

	const isMoved = saved?.uri !== uri;
	const hasOtherLibrary = saved !== null && existsSync(libraryOf(path));
	const isTaken = existsSync(path) || hasOtherLibrary;
	if (isMoved && isTaken) {
		throw refusal("another post already uses this URL");
	}

	if (saved && readPostOrFail(saved.uri).revision !== saved.revision) {
		throw refusal("the post changed on disk, reload the page to see it");
	}

	const day = new Date(date);
	const dayParts = [day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()];
	const text = `export const metadata = {
    title: ${quoted(title)},
    description: ${quoted(description)},
    date: new Date(Date.UTC(${dayParts.join(", ")})),
${hidden ? HIDDEN_LINE : ""}}

${wrapProse(body, tree).trim()}
`;

	const library = libraryOf(savedPath);
	if (isMoved && existsSync(library)) renameSync(library, libraryOf(path));

	writeFileSync(path, text);
	if (saved && isMoved) rmSync(savedPath);

	return { uri, revision: readPostOrFail(uri).revision };
}

export function setHidden(uri: string, hidden: boolean): SavedPost {
	const { text } = readPostOrFail(uri);
	const visible = text.replace(METADATA_PATTERN, (metadata) =>
		metadata.replace(/^\s*hidden:.*\n/m, ""),
	);
	const next = hidden ? visible.replace(/^\}/m, `${HIDDEN_LINE}}`) : visible;
	writeFileSync(postPath(uri), next);

	return { uri, revision: readPostOrFail(uri).revision };
}

export async function saveImage(image: File) {
	const extension = extname(image.name).toLowerCase();
	if (!IMAGE_EXTENSIONS.includes(extension)) {
		throw refusal(`The site cannot show "${image.name}".`, 415);
	}

	const pixels = await image.bytes();
	const slug = slugOf(basename(image.name, extname(image.name))) || "image";
	let name = `${slug}${extension}`;
	for (let copy = 2; existsSync(`public/images/${name}`); copy++) {
		name = `${slug}-${copy}${extension}`;
	}
	writeFileSync(`public/images/${name}`, pixels);

	return name;
}
