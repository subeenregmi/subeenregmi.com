declare module "@citation-js/plugin-bibtex";

declare module "@citation-js/core" {
	interface CslName {
		given?: string;
		family?: string;
		"non-dropping-particle"?: string;
	}

	export interface CslItem {
		id: string;
		title?: string;
		author?: CslName[];
		issued?: { "date-parts": number[][] };
		type: string;
		genre?: string;
		number?: string;
		version?: string;
		publisher?: string;
		"container-title"?: string;
		DOI?: string;
		URL?: string;
	}

	export const plugins: {
		input: {
			chain(text: string, options: { generateGraph: boolean }): CslItem[];
		};
	};
}
