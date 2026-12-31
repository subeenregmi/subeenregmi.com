import type { RehypeShikiOptions } from "@shikijs/rehype";

type Transformer = NonNullable<RehypeShikiOptions["transformers"]>[number];

const commandRe = /^\$ ((?:.*\\\n)*.*)$/gm;

const colorScopes = {
	"var(--color-ink-muted)": [
		"comment",
		"punctuation.definition.comment",
		"punctuation.separator.prompt",
		"meta.diff.header",
		"meta.diff.range",
	],
	"var(--color-ink-soft)": ["punctuation", "keyword.operator", "meta.output"],
	"var(--color-sred)": [
		"keyword",
		"keyword.operator.logical.python",
		"keyword.operator.new",
		"storage",
		"entity.name.tag",
		"entity.name.function.decorator",
		"markup.deleted",
		"punctuation.definition.deleted",
	],
	"var(--color-sgreen)": [
		"string",
		"punctuation.definition.string",
		"markup.inserted",
		"punctuation.definition.inserted",
	],
	"var(--color-sblue)": [
		"entity.name.function",
		"entity.name.command",
		"entity.other.attribute-name",
		"support.function",
		"support.type.property-name",
		"variable.function",
	],
	"var(--color-spurple)": [
		"constant",
		"entity.name.type",
		"entity.name.class",
		"entity.other.inherited-class",
		"support.type",
		"support.class",
		"support.constant",
	],
};

export const codeTheme = {
	name: "site",
	colors: {
		"editor.foreground": "var(--color-ink)",
		"editor.background": "var(--color-code)",
	},
	settings: Object.entries(colorScopes).map(([foreground, scope]) => ({
		scope,
		settings: { foreground },
	})),
};

export const consoleLanguage = {
	name: "console",
	scopeName: "text.console",
	patterns: [
		{ match: "^\\s*#.*", name: "comment" },
		{
			begin: "^(\\$)\\s+",
			beginCaptures: { 1: { name: "punctuation.separator.prompt" } },
			end: "$",
			patterns: [
				{ match: "\"[^\"]*\"|'[^']*'", name: "string" },
				{ match: "(?<=^\\$ )sudo\\b", name: "keyword" },
				{
					match: "(?<=^\\$ |sudo |[|&;] )[^\\s\"'|&;-][^\\s\"'|&;]*",
					name: "entity.name.command",
				},
				{ match: "(?<=\\s)--?[\\w-]+", name: "constant.other.option" },
				{ match: "[|&;<>]+", name: "keyword.operator" },
			],
		},
		{ match: ".+", name: "meta.output" },
	],
};

export const copyable: Transformer = {
	name: "copyable",
	pre(block) {
		const isCopyable = this.options.meta?.__raw
			?.split(" ")
			.includes("copyable");
		if (!isCopyable) return;

		const commands = Array.from(
			this.source.matchAll(commandRe),
			([, command]) => command,
		);

		block.properties["data-copy"] =
			commands.length > 0 ? commands.join("\n") : this.source;
	},
};
