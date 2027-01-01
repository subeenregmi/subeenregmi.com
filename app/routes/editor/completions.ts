import {
	autocompletion,
	type Completion,
	type CompletionContext,
	type CompletionResult,
	type CompletionSource,
	completionStatus,
	snippet,
	snippetCompletion,
	startCompletion,
} from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { blogComponents } from "@/blogComponents";
import { addPaper, OPEN_CITATION_PATTERN } from "./citing";
import { closestNode } from "./closestNode";
import { fetchJsonOrFail } from "./fetchJson";
import { headings } from "./headings";
import { fetchReferences, fetchSyntax, type References } from "./hints";
import { folderOf, openTagAt } from "./jsx";
import { startTagHelp } from "./languageClient";
import {
	colorSquares,
	completeCode,
	isImported,
	LOWEST_BOOST,
	PROPERTY,
	showComponent,
} from "./languageCompletions";
import { FORMULAS } from "./markdownSyntax";
import { isPaper } from "./paperSource";

const MODULE_CODE = ["ModuleCode"];
const CODE_NODES = ["FencedCode", "InlineCode", ...MODULE_CODE];
const CHECK_MS = 100;
const MAX_CHECKS = 50;
const TAG_START_PATTERN = /<\w*$/;
const VOID_ELEMENTS = [
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"source",
	"track",
	"wbr",
];
const FENCE = "```";

const ONE_ARGUMENT_COMMANDS =
	"bar boldsymbol boxed cancel ddot dot hat mathbb mathbf mathcal mathfrak mathit mathrm mathsf operatorname overbrace overline sqrt tag text tilde underbrace underline vec widehat widetilde";

const LATEX_SNIPPETS: Record<string, string> = {
	binom: "\\binom{#{n}}{#{k}}#{}",
	dfrac: "\\dfrac{#{above}}{#{below}}#{}",
	frac: "\\frac{#{above}}{#{below}}#{}",
	int: "\\int_{#{from}}^{#{to}} #{}",
	left: "\\left(#{}\\right)#{}",
	lim: "\\lim_{#{x \\to 0}} #{}",
	overset: "\\overset{#{above}}{#{base}}#{}",
	prod: "\\prod_{#{i=1}}^{#{n}} #{}",
	sum: "\\sum_{#{i=1}}^{#{n}} #{}",
	textcolor: "\\textcolor{#{color}}{#{text}}#{}",
	underset: "\\underset{#{below}}{#{base}}#{}",
	...Object.fromEntries(
		ONE_ARGUMENT_COMMANDS.split(" ").map((name) => [name, `\\${name}{#{}}#{}`]),
	),
};

const DOLLAR_PATTERN = /(?<!\\)\$/g;

const includesEveryWord = (text: string, words: string) =>
	words
		.toLowerCase()
		.split(/\s+/)
		.every((word) => text.toLowerCase().includes(word));

function isInMath({ state, pos }: CompletionContext) {
	if (closestNode(state, pos, -1, FORMULAS)) return true;

	const line = state.doc.lineAt(pos);
	const dollars = state.sliceDoc(line.from, pos).match(DOLLAR_PATTERN) ?? [];
	return dollars.length % 2 === 1;
}

const applyOver =
	(insert: string, before: string, after: string) =>
	(view: EditorView, _: Completion, from: number, to: number) => {
		const start = from - before.length;
		const isClosed = view.state.sliceDoc(to, to + after.length) === after;
		const end = isClosed ? to + after.length : to;
		const caption = insert.lastIndexOf('"');
		const cursor = caption < 0 ? insert.length : caption;

		view.dispatch({
			changes: { from: start, to: end, insert },
			selection: { anchor: start + cursor },
		});
	};

const outsideCode =
	(source: CompletionSource): CompletionSource =>
	(context) =>
		closestNode(context.state, context.pos, -1, CODE_NODES)
			? null
			: source(context);

const showImage = (url: string) => () => {
	const image = document.createElement("img");
	image.src = url;

	return image;
};

async function makeComponent(
	view: EditorView,
	tag: string,
	onMake: (tag: string) => void,
) {
	await fetchJsonOrFail(`/api/components/${folderOf(tag)}`, { method: "POST" });
	for (let check = 0; !(tag in blogComponents); check++) {
		if (check === MAX_CHECKS) throw new Error(`<${tag} /> did not load`);

		await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
	}

	const { head } = view.state.selection.main;
	const from = head - `<${tag}`.length;
	if (view.state.sliceDoc(from, head) !== `<${tag}`) return;

	const isLast = !view.state.sliceDoc(head).startsWith("\n\n");
	const insert = isLast ? " />\n\n" : " />";
	view.dispatch({
		changes: { from: head, insert },
		selection: { anchor: head + " />\n\n".length },
	});
	onMake(tag);
}

const completeComponent =
	(
		onMake: (tag: string) => void,
		onProblem: (message: string) => void,
	): CompletionSource =>
	({ view, state, pos }) => {
		const typed = state.sliceDoc(0, pos).match(TAG_START_PATTERN)?.[0];
		if (!view || typed === undefined) return null;

		const tag = typed.slice(1);
		const components = Object.keys(blogComponents).map((name) => ({
			label: `<${name} />`,
			boost: 1,
			info: showComponent(view, name),
		}));
		const isNew = /^[A-Z]/.test(tag) && !(tag in blogComponents);
		const maker = {
			label: `<${tag} />`,
			displayLabel: `make <${tag} />`,
			detail: "a new component",
			boost: LOWEST_BOOST,
			apply: () =>
				makeComponent(view, tag, onMake).catch(({ message }) =>
					onProblem(message),
				),
		};

		return {
			from: pos - typed.length,
			options: isNew ? [...components, maker] : components,
		};
	};

const completeTag: CompletionSource = async (context) => {
	const { view, state, pos } = context;
	if (!view || !openTagAt(state, pos)) return null;

	startTagHelp(view);
	const typed = context.matchBefore(TAG_START_PATTERN);
	if (!typed) return completeCode(context, (item) => !isImported(item));

	const html = await completeCode(
		context,
		({ kind, label }) => kind === PROPERTY && /^[a-z]/.test(label),
	);
	const options = (html?.options ?? []).map(({ label, info }) => {
		const rest = VOID_ELEMENTS.includes(label) ? " #{} />" : `>#{}</${label}>`;

		return snippetCompletion(`<${label}${rest}`, { label: `<${label}`, info });
	});
	return { from: typed.from, options };
};

const completeModuleCode: CompletionSource = (context) => {
	const { view, state, pos } = context;
	if (!view || !closestNode(state, pos, -1, MODULE_CODE)) return null;

	startTagHelp(view);
	return completeCode(context, (item) => !isImported(item));
};

const openBraces =
	(command: string) =>
	(view: EditorView, _: Completion, from: number, to: number) => {
		view.dispatch({
			changes: { from, to, insert: `${command}{}` },
			selection: { anchor: from + `${command}{`.length },
		});
		startCompletion(view);
	};

async function completeCommand(
	context: CompletionContext,
): Promise<CompletionResult | null> {
	const typed = context.matchBefore(/\\+[A-Za-z]*$/);
	if (!typed) return null;

	if (!isInMath(context)) {
		const isCite = "\\cite".startsWith(typed.text) && typed.text !== "\\";
		const cite = {
			label: "\\cite",
			detail: "a paper",
			apply: openBraces("\\cite"),
		};
		return isCite ? { from: typed.from, options: [cite] } : null;
	}

	const slashes = typed.text.lastIndexOf("\\") + 1;
	const isLineBreak = slashes % 2 === 0;
	if (isLineBreak) return null;

	const { commands } = await fetchSyntax();

	return {
		from: typed.from + slashes - 1,
		options: commands.map(({ name, symbol }) => {
			const completion = { label: `\\${name}`, detail: symbol };
			if (name === "begin")
				return { ...completion, apply: openBraces("\\begin") };

			const template = LATEX_SNIPPETS[name];
			return template
				? snippetCompletion(template, { ...completion, boost: 1 })
				: completion;
		}),
		validFor: /^\\[A-Za-z]*$/,
	};
}

async function completeEnvironment(
	context: CompletionContext,
): Promise<CompletionResult | null> {
	const typed = context.matchBefore(/\\begin\{[\w*]*$/);
	if (!typed) return null;

	const { environments } = await fetchSyntax();

	return {
		from: typed.from + "\\begin{".length,
		options: environments.map((label) => ({
			label,
			apply(
				view: EditorView,
				completion: Completion,
				from: number,
				to: number,
			) {
				const isClosed = view.state.sliceDoc(to, to + 1) === "}";
				const fill = snippet(`${label}}\n\t#{}\n\\end{${label}}`);
				fill(view, completion, from, isClosed ? to + 1 : to);
			},
		})),
		validFor: /^[\w*]*$/,
	};
}

async function completeLanguage(
	context: CompletionContext,
): Promise<CompletionResult | null> {
	const typed = context.matchBefore(/^\s*```\w+$/);
	if (!typed) return null;

	const block = closestNode(context.state, context.pos, -1, ["FencedCode"]);
	const isClosingFence = block !== null && block.from < typed.from;
	if (isClosingFence) return null;

	const { languages } = await fetchSyntax();

	return {
		from: typed.from + typed.text.indexOf(FENCE) + FENCE.length,
		options: languages,
		validFor: /^\w*$/,
	};
}

const WIKI_PATTERN = /!?\[\[[^\]\n]*$/;
const TARGET_PATTERN = /!?\[[^\]\n]*\]\([^)\s]*$/;

function referencesFor(
	context: CompletionContext,
	references: References,
): CompletionResult | null {
	const wiki = context.matchBefore(WIKI_PATTERN);
	const typed = wiki ?? context.matchBefore(TARGET_PATTERN);
	if (!typed) return null;

	const opening = wiki ? "[[" : "](";
	const start = typed.text.lastIndexOf(opening) + opening.length;
	const words = typed.text.slice(start);
	const isEmptyLink = typed.text.slice(0, start).endsWith("[](");

	const isImage = typed.text.startsWith("!");
	const images = references.images.map((url) => ({
		url,
		title: (url.split("/").at(-1) ?? "")
			.replace(/\.\w+$/, "")
			.replaceAll("-", " "),
		info: showImage(url),
	}));
	const sections = headings(context.state).map(({ title, id }) => ({
		url: `#${id}`,
		title,
		info: undefined,
	}));
	const posts = references.posts.map((post) => ({ ...post, info: undefined }));
	const targets = isImage ? images : [...posts, ...sections, ...images];

	const options = targets
		.filter(({ url, title }) => includesEveryWord(`${title} ${url}`, words))
		.map(({ url, title, info }) => {
			const mark = isImage ? "!" : "";
			const caption = isImage ? ' ""' : "";
			const link = `${mark}[${title}](${url}${caption})`;

			if (wiki) {
				const apply = applyOver(link, `${mark}[[`, "]]");
				return { label: title, detail: url, info, apply };
			}

			const apply = isEmptyLink
				? applyOver(link, `${mark}[](`, ")")
				: undefined;
			return { label: url, detail: title, info, apply };
		});

	return {
		from: typed.from + start,
		filter: false,
		options,
		update: (_result, _from, _to, next) => referencesFor(next, references),
	};
}

async function completeReference(context: CompletionContext) {
	const isTyped =
		context.matchBefore(WIKI_PATTERN) ?? context.matchBefore(TARGET_PATTERN);

	return isTyped ? referencesFor(context, await fetchReferences()) : null;
}

const completePaper =
	(onProblem: (message: string) => void): CompletionSource =>
	async (context) => {
		const typed = context.matchBefore(OPEN_CITATION_PATTERN);
		if (!typed) return null;

		const lastKey = typed.text.match(/[{,]\s*([^{,]*)$/)?.[1] ?? "";
		const { papers } = await fetchReferences();
		const known = papers
			.filter(({ key, summary }) =>
				includesEveryWord(`${key} ${summary}`, lastKey),
			)
			.map(({ key, summary }) => ({ label: key, detail: summary }));
		const added = {
			label: lastKey,
			displayLabel: "add this paper",
			detail: lastKey,
			apply: (view: EditorView) => addPaper(view, lastKey, lastKey, onProblem),
		};
		const hint = {
			label: "to add a paper, paste its link, DOI or BibTeX here",
			apply: () => {},
		};

		return {
			from: context.pos - lastKey.length,
			filter: false,
			options: isPaper(lastKey) ? [added] : [...known, hint],
		};
	};

const reopenAfterDelete = EditorView.updateListener.of(
	({ view, state, transactions }) => {
		const isDelete = transactions.some((transaction) =>
			transaction.isUserEvent("delete.backward"),
		);
		if (isDelete && completionStatus(state) === null) startCompletion(view);
	},
);

export const completions = (
	onProblem: (message: string) => void,
	onMake: (tag: string) => void,
) => [
	reopenAfterDelete,
	autocompletion({
		icons: false,
		addToOptions: colorSquares,
		override: [
			completeLanguage,
			completeModuleCode,
			outsideCode(completeComponent(onMake, onProblem)),
			outsideCode(completeTag),
			outsideCode(completeCommand),
			outsideCode(completeEnvironment),
			outsideCode(completeReference),
			outsideCode(completePaper(onProblem)),
		],
	}),
];
