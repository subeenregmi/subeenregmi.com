import type { BlogMetadata } from "*.mdx";
import { createHash } from "node:crypto";
import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { basename, extname } from "node:path";
import { createProcessor, evaluate } from "@mdx-js/mdx";
import * as jsxRuntime from "react/jsx-runtime";
import { redirect } from "react-router";
import { libraryOf } from "../../../citations.ts";
import { mdxOptions } from "../../../mdxOptions.ts";
import { METADATA_PATTERN } from "../../../publishedPosts.ts";
import { postFile, withMetadata } from "./postFile.ts";
import { type PostPage, pageUrl } from "./postPages.ts";
import { unwrapProse, wrapProse } from "./prose.server.ts";
import { runProblem, type ShownText } from "./runProblem.server.ts";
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
	fileText: string | null;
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

const mdxProcessor = createProcessor(mdxOptions);

declare global {
	var movedPosts: Map<string, string> | undefined;
}
globalThis.movedPosts ??= new Map();
const moves = globalThis.movedPosts;

export const refusal = (message: string, status = 409) =>
	Response.json({ message }, { status });

export function postPath(uri: string) {
	if (URI_PATTERN.test(uri)) return `blogs/${uri}.mdx`;

	throw refusal("the URL can hold only a-z, 0-9 and single hyphens", 400);
}

export function readPostOrFail(uri: string) {
	const path = postPath(uri);
	if (!existsSync(path)) throw refusal("there is no post with this URL", 404);

	const text = readFileSync(path, "utf8");
	const revision = createHash("sha256").update(text).digest("hex");
	return { text, revision };
}

export const postSavedAt = (uri: string) => statSync(postPath(uri)).mtimeMs;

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
	fileText: null,
});

async function readMetadataOrFail(text: string) {
	const [header] = text.match(METADATA_PATTERN) ?? [];
	if (!header || !text.startsWith(header)) {
		throw refusal("the file must start with its metadata");
	}

	try {
		const { metadata } = await evaluate(header, jsxRuntime);
		const {
			title,
			description,
			date,
			hidden = false,
		} = metadata as BlogMetadata;
		const isComplete =
			typeof title === "string" && typeof description === "string";
		if (!isComplete) throw new Error("a title or a description is missing");

		return { header, title, description, date: dayOf(date), hidden };
	} catch (error) {
		throw refusal(`the metadata has a mistake: ${(error as Error).message}`);
	}
}

export async function parseFile(uri: string, text: string): Promise<Post> {
	const metadata = await readMetadataOrFail(text);
	const { header, title, description, date, hidden } = metadata;

	const source = text.slice(header.length).trimEnd();
	const body = await parseMdxOrFail(source, uri && postPath(uri))
		.then((tree) => unwrapProse(source, tree))
		.catch(() => source);

	return { uri, title, description, date, hidden, body };
}

export async function openPost(uri: string, page: PostPage): Promise<OpenPost> {
	const movedUri = existsSync(postPath(uri)) ? undefined : moves.get(uri);
	if (movedUri) throw redirect(pageUrl(page, movedUri));

	const { text, revision } = readPostOrFail(uri);

	return {
		post: await parseFile(uri, text),
		saved: { uri, revision },
		fileText: null,
	};
}

async function checkRuns(text: string, path: string, shown: ShownText) {
	const problem = await runProblem(text, path, shown);

	if (problem) throw refusal(problem);
}

function writePost(
	uri: string,
	text: string,
	saved: SavedPost | null,
): SavedPost {
	const path = postPath(uri);
	const savedPath = postPath(saved?.uri ?? uri);

	const isMoved = saved?.uri !== uri;
	const hasOtherLibrary = saved !== null && existsSync(libraryOf(path));
	const isTaken = existsSync(path) || hasOtherLibrary;
	if (isMoved && isTaken) {
		throw refusal("another post already uses this URL");
	}

	if (saved && readPostOrFail(saved.uri).revision !== saved.revision) {
		throw refusal("the post changed on disk, reload the page to see it");
	}

	const library = libraryOf(savedPath);
	if (isMoved && existsSync(library)) renameSync(library, libraryOf(path));

	writeFileSync(path, text);
	if (saved && isMoved) {
		rmSync(savedPath);
		moves.set(saved.uri, uri);
	}

	return { uri, revision: readPostOrFail(uri).revision };
}

export async function savePost(post: Post, saved: SavedPost | null) {
	const savedPath = postPath(saved?.uri ?? post.uri);
	const tree = await parseMdxOrFail(post.body, savedPath);
	const text = postFile(post, wrapProse(post.body, tree));
	await checkRuns(text, savedPath, { source: post.body, tree });

	return writePost(post.uri, text, saved);
}

export async function saveFile(
	uri: string,
	text: string,
	saved: SavedPost | null,
) {
	const { header, ...metadata } = await readMetadataOrFail(text);
	const savedPath = postPath(saved?.uri ?? uri);
	const tree = await parseMdxOrFail(text, savedPath);
	await checkRuns(text, savedPath, { source: text, tree });

	return { ...writePost(uri, text, saved), metadata };
}

export function setHidden(uri: string, hidden: boolean): SavedPost {
	const { text } = readPostOrFail(uri);
	writeFileSync(postPath(uri), withMetadata(text, { hidden }));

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
