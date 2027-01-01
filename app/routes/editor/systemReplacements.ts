import { EditorView } from "@codemirror/view";

const DOUBLE_SPACE_STOP = ". ";

// macOS replaces the letter before the cursor by its offset in the text. Chrome
// counts images in that offset and macOS does not, so after a picture or a
// hidden mark Chrome replaces a letter or a line break further up.
export const systemReplacements = EditorView.domEventHandlers({
	beforeinput: (event, view) => {
		const { head, empty } = view.state.selection.main;
		const isReplacement =
			empty &&
			event.inputType === "insertText" &&
			getSelection()?.isCollapsed === false;
		if (!isReplacement || !event.data) return false;

		const insert = event.data === DOUBLE_SPACE_STOP ? "  " : event.data;
		const from = head - 1;
		view.dispatch({
			changes: { from, to: head, insert },
			selection: { anchor: from + insert.length },
			userEvent: "input.type",
		});
		return true;
	},
});
