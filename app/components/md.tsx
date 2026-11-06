import type { MDXComponents } from "mdx/types";
import Marker from "@/assets/marker.svg";
import ChapterHeading from "./chapterHeading";
import { StyledLink } from "./links";

export const markdownComponents: MDXComponents = {
	h1: (props) => <ChapterHeading heading="h1" props={props} />,
	h2: (props) => <ChapterHeading heading="h2" props={props} />,
	h3: (props) => <ChapterHeading heading="h3" props={props} />,
	h4: (props) => <h4 className="font-bold my-4" {...props} />,
	h5: (props) => <h5 className="font-bold my-4" {...props} />,
	h6: (props) => <h5 className="font-bold my-4" {...props} />,
	p: (props) => <p {...props} />,
	strong: (props) => <strong className="font-bold" {...props} />,
	ul: (props) => (
		<ul
			className="list-outside ml-6"
			style={{
				listStyleImage: `url("${Marker}")`,
			}}
			{...props}
		/>
	),
	li: (props) => <li className="pl-2 my-1" {...props} />,
	a: (props) => <StyledLink url={props.href} {...props} external={true} />,
	kbd: (props) => <kbd {...props} />,
	ol: (props) => (
		<ol
			className="list-decimal ml-6 marker:font-bold marker:text-swhite-45 marker:font-sister marker:text-[0.95em]"
			{...props}
		/>
	),
	input: (props) => <input className="mr-2" {...props} />,
	blockquote: (props) => (
		<blockquote
			className="border-l-2 italic bg-swhite-18 px-4 py-2 my-2"
			{...props}
		/>
	),
	hr: (props) => <hr className="my-5" {...props} />,
	details: (props) => <details {...props} />,
	summary: (props) => <summary {...props} />,
};
