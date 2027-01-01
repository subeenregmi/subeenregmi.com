import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";

export function closestNode(
	state: EditorState,
	position: number,
	side: 1 | -1,
	names: string[],
) {
	let node = syntaxTree(state).resolveInner(position, side);
	while (node.parent && !names.includes(node.name)) node = node.parent;

	return names.includes(node.name) ? node : null;
}
