const ARXIV_PATTERN = /(?:^|arxiv\.org\/(?:abs|pdf)\/|arXiv:)(\d{4}\.\d{4,5})/i;
const DOI_PATTERN = /10\.\d{4,9}\/[^\s"<>{}]+/;
const PAPER_PATTERN = /^(?:@\w+\s*\{|https?:\/\/\S+$)/;

export function doiOf(text: string) {
	const arxivId = text.trim().match(ARXIV_PATTERN)?.[1];

	return arxivId ? `10.48550/arXiv.${arxivId}` : text.match(DOI_PATTERN)?.[0];
}

export const isPaper = (text: string) =>
	PAPER_PATTERN.test(text) || doiOf(text) !== undefined;
