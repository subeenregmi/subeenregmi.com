import { run } from "@mdx-js/mdx";
import type { MDXContent } from "mdx/types";
import {
	Component,
	memo,
	type PropsWithChildren,
	useEffect,
	useRef,
	useState,
} from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { blogComponents } from "@/blogComponents";
import Icon from "@/components/icon";
import { markdownComponents } from "@/components/md";
import { cn } from "@/utils";
import { fetchCompiledMdx } from "./compiledMdx";
import ComponentEditor from "./componentEditor";
import type { RenderedBlock } from "./renderedBlocks";
import { shownElements } from "./spacing";

const COMPONENT_PATTERN = /^<([A-Z]\w*)/;
const TOOL_CLASS =
	"inline-flex items-center justify-center rounded-md bg-surface-1 text-sm text-ink-muted hover:text-ink cursor-pointer";
const CONTROLS = "a, button, input, select, summary, textarea";

const inlineComponents = {
	p: ({ children }: PropsWithChildren) => children,
};

type Rendered =
	| { source: string; renderContent: MDXContent }
	| { source: string; problem: { message: string } };

const renderings = new Map<string, Promise<Rendered>>();
const finished = new Map<string, Rendered>();

async function fetchRendered(source: string): Promise<Rendered> {
	try {
		const compiled = await fetchCompiledMdx(source);
		if ("problem" in compiled) throw new Error(compiled.problem.message);

		const baseUrl = window.location.href;
		const module = await run(compiled.code, { ...jsxRuntime, baseUrl });
		return { source, renderContent: module.default };
	} catch (problem) {
		const { message } = problem as Error;

		return { source, problem: { message } };
	}
}

function renderingOf(source: string) {
	const known = renderings.get(source);
	if (known) return known;

	const rendering = fetchRendered(source).then((rendered) => {
		finished.set(source, rendered);

		return rendered;
	});
	renderings.set(source, rendering);
	return rendering;
}

function useRendered(source: string) {
	const [latest, setLatest] = useState<Rendered>();

	useEffect(() => {
		let isCurrent = true;
		renderingOf(source).then((rendered) => {
			if (isCurrent) setLatest(rendered);
		});

		return () => {
			isCurrent = false;
		};
	}, [source]);

	return finished.get(source) ?? latest;
}

const Problem = ({ message }: { message: string }) => (
	<span className="font-code text-base text-sred">{message}</span>
);

class ProblemBoundary extends Component<
	PropsWithChildren<{ source: string }>,
	{ problem?: Error }
> {
	state: { problem?: Error } = {};

	static getDerivedStateFromError(problem: Error) {
		return { problem };
	}

	componentDidUpdate({ source }: { source: string }) {
		if (source !== this.props.source) this.setState({ problem: undefined });
	}

	render() {
		const { problem } = this.state;

		return problem ? (
			<Problem message={problem.message} />
		) : (
			this.props.children
		);
	}
}

interface ContentProps {
	renderContent: MDXContent;
	isInline: boolean;
}

const Content = ({ renderContent, isInline }: ContentProps) =>
	renderContent({
		components: {
			...markdownComponents,
			...blogComponents,
			...(isInline && inlineComponents),
		},
	});

export function RenderedMdx({
	source,
	isInline = false,
}: {
	source: string;
	isInline?: boolean;
}) {
	const rendered = useRendered(source);
	if (!rendered) return null;

	if ("problem" in rendered) return <Problem {...rendered.problem} />;

	return (
		<ProblemBoundary source={rendered.source}>
			<Content renderContent={rendered.renderContent} isInline={isInline} />
		</ProblemBoundary>
	);
}

function trimOuterMargins(content: HTMLElement) {
	const shown = shownElements(content);
	if (shown.length === 0) return;

	const box = content.getBoundingClientRect();
	const { top } = shown[0].getBoundingClientRect();
	const { bottom } = shown[shown.length - 1].getBoundingClientRect();
	content.style.marginTop = `${box.top - top}px`;
	content.style.marginBottom = `${bottom - box.bottom}px`;
}

function MdxBlock({
	source,
	isInline,
	edit,
	isCodeOpen,
	onCode,
	onResize,
}: Pick<RenderedBlock, "source" | "isInline" | "edit"> & {
	isCodeOpen: boolean;
	onCode: (tag: string | null) => void;
	onResize: () => void;
}) {
	const Wrapper = isInline ? "span" : "div";
	const content = useRef<HTMLDivElement & HTMLSpanElement>(null);
	const code = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const element = content.current;
		if (!element) return;

		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				if (!isInline) trimOuterMargins(element);
				onResize();
			});
		});
		observer.observe(element);
		if (code.current) observer.observe(code.current);

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [isInline, onResize]);

	const [, tag] = source.match(COMPONENT_PATTERN) ?? [];
	const isComponent = tag !== undefined;
	const inlineClass = isComponent ? "group relative" : "cursor-text";
	const toolClass = cn(TOOL_CLASS, isInline ? "size-7" : "size-9");

	return (
		<Wrapper
			className={isInline ? inlineClass : "group relative flow-root"}
			onMouseDown={(event) => {
				const { target } = event;
				const isControl = target instanceof Element && target.closest(CONTROLS);
				if (!(target instanceof Element) || isComponent || isControl) return;

				event.preventDefault();
				edit(target);
			}}
		>
			<Wrapper
				ref={content}
				className={isInline ? "cm-rendered" : "cm-rendered flow-root"}
			>
				<RenderedMdx source={source} isInline={isInline} />
			</Wrapper>
			{isComponent && (
				<span
					className={cn(
						"absolute z-10 flex gap-1 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100",
						isInline ? "bottom-full left-0" : "top-1 right-1",
					)}
				>
					{tag in blogComponents && (
						<button
							type="button"
							aria-label={isCodeOpen ? "close the code" : "open the code"}
							title={isCodeOpen ? "close the code" : "open the code"}
							className={toolClass}
							onClick={() => onCode(isCodeOpen ? null : tag)}
						>
							<Icon variant="code" />
						</button>
					)}
					<button
						type="button"
						aria-label="edit this component"
						title="edit the tag"
						className={toolClass}
						onMouseDown={(event) => {
							event.preventDefault();
							edit(event.currentTarget);
						}}
					>
						<Icon variant="pen" />
					</button>
				</span>
			)}
			{!isInline && (
				<div ref={code}>
					{isComponent && isCodeOpen && (
						<ComponentEditor tag={tag} onClose={() => onCode(null)} />
					)}
				</div>
			)}
		</Wrapper>
	);
}

export default memo(MdxBlock);
