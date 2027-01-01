import { syntaxTree } from "@codemirror/language";
import { type Diagnostic, linter } from "@codemirror/lint";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { fetchCompiledMdx } from "./compiledMdx";
import { fetchSyntax } from "./hints";
import { hasNewTagProblems, tagProblems } from "./languageClient";
import { FORMULAS } from "./markdownSyntax";

const MATH_ERROR_PATTERN = /"data-mjx-error": ("(?:[^"\\]|\\.)*")/;
const COMMAND_PATTERN = /\\(?:([A-Za-z]+)|.)/gs;

async function mdxProblems({ doc }: EditorState): Promise<Diagnostic[]> {
	const compiled = await fetchCompiledMdx(doc.toString());
	if (!("problem" in compiled)) return [];

	const { message, offset } = compiled.problem;
	const { from, to } = doc.lineAt(Math.min(offset, doc.length));

	return [{ from, to, message, severity: "error" }];
}

async function formulaProblems(
	source: string,
	from: number,
): Promise<Diagnostic[]> {
	const compiled = await fetchCompiledMdx(source);
	const error = "code" in compiled && compiled.code.match(MATH_ERROR_PATTERN);
	if (error) {
		const to = from + source.length;
		return [{ from, to, message: JSON.parse(error[1]), severity: "error" }];
	}

	const { commands } = await fetchSyntax();
	const known = new Set(commands.map(({ name }) => name));

	return [...source.matchAll(COMMAND_PATTERN)]
		.filter(([, name]) => name !== undefined && !known.has(name))
		.map(({ 0: command, index }) => ({
			from: from + index,
			to: from + index + command.length,
			message: `MathJax has no command ${command}`,
			severity: "error",
		}));
}

const findProblems = async ({ state }: EditorView) => {
	const formulas: Promise<Diagnostic[]>[] = [];

	syntaxTree(state).iterate({
		enter({ name, from, to }) {
			if (!FORMULAS.includes(name)) return;

			formulas.push(formulaProblems(state.sliceDoc(from, to), from));
			return false;
		},
	});

	const found = await Promise.all([mdxProblems(state), ...formulas]);
	return [...found.flat(), ...state.field(tagProblems)];
};

export const problems = [
	tagProblems,
	linter(findProblems, { needsRefresh: hasNewTagProblems }),
];
