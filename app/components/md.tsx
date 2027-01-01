import type { MDXComponents } from "mdx/types";
import Marker from "@/assets/marker.svg";
import { cn } from "@/utils";
import ChapterHeading from "./chapterHeading";
import CodeBlock from "./codeBlock";
import JumpLink from "./jumpLink";
import { StyledLink } from "./links";

export const PROSE_CLASS =
	"font-prose text-[1.0625rem]/[1.55] md:text-[1.3125rem]/[1.55] font-normal";

export const markdownComponents: MDXComponents = {
	h1: (props) => <ChapterHeading heading="h1" props={props} />,
	h2: (props) => <ChapterHeading heading="h2" props={props} />,
	h3: (props) => <ChapterHeading heading="h3" props={props} />,
	h4: (props) => <h4 className="font-heading font-bold my-4" {...props} />,
	h5: (props) => <h5 className="font-heading font-bold my-4" {...props} />,
	h6: (props) => <h5 className="font-heading font-bold my-4" {...props} />,
	p: (props) => (
		<p
			className="my-[1.2em] first:mt-0 last:mb-0 [section+&]:mt-[0.9em] [&:has(+ul,+ol,+pre,+div)]:mb-[0.5em]"
			{...props}
		/>
	),
	strong: (props) => <strong className="font-bold" {...props} />,
	ul: ({ className, ...props }) => (
		<ul
			className={cn("list-outside ml-6", className)}
			style={{
				listStyleImage: `url("${Marker}")`,
			}}
			{...props}
		/>
	),
	li: ({ className, ...props }) => (
		<li className={cn("pl-2 my-1", className)} {...props} />
	),
	a: ({ href, ...props }) =>
		href.startsWith("#") ? (
			<JumpLink {...props} url={href} />
		) : (
			<StyledLink {...props} url={href} external />
		),
	img: ({ alt, ...props }) => (
		<img alt={alt} className="mx-auto my-[2em] max-h-75" {...props} />
	),
	pre: (props) => <CodeBlock {...props} />,
	table: (props) => (
		<div className="mt-[0.5em] mb-[1.8em] overflow-x-auto rounded-[10px] border border-line bg-code">
			<table {...props} />
		</div>
	),
	kbd: (props) => <kbd {...props} />,
	ol: ({ className, ...props }) => (
		<ol
			className={cn(
				"list-decimal ml-6 marker:font-bold marker:text-ink-muted marker:font-sister marker:text-[0.95em]",
				className,
			)}
			{...props}
		/>
	),
	input: (props) => <input className="mr-2" {...props} />,
	blockquote: (props) => (
		<blockquote
			className="border-l-2 italic bg-surface-1 px-4 py-2 my-[1.2em]"
			{...props}
		/>
	),
	hr: (props) => <hr className="my-5" {...props} />,
	details: (props) => <details {...props} />,
	summary: (props) => <summary {...props} />,
};
