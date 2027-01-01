import { run } from "@mdx-js/mdx";
import type { MDXModule } from "mdx/types";
import {
	Component,
	memo,
	type PropsWithChildren,
	Suspense,
	use,
	useDeferredValue,
	useEffect,
	useRef,
} from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { blogComponents } from "@/blogComponents";
import Icon from "@/components/icon";
import { markdownComponents } from "@/components/md";
import { fetchCompiledMdx } from "./compiledMdx";
import ComponentEditor from "./componentEditor";
import type { RenderedBlock } from "./renderedBlocks";
import { shownElements } from "./spacing";

const COMPONENT_PATTERN = /^<([A-Z]\w*)/;
const TOOL_CLASS =
	"inline-flex items-center justify-center size-9 rounded-md bg-surface-1 text-sm text-ink-muted hover:text-ink cursor-pointer";
const CONTROLS = "a, button, input, select, summary, textarea";

const inlineComponents = {
	p: ({ children }: PropsWithChildren) => children,
};

const mdxModules = new Map<string, Promise<MDXModule>>();

async function fetchMdxModule(source: string) {
	const compiled = await fetchCompiledMdx(source);
	if ("problem" in compiled) throw new Error(compiled.problem.message);

	return run(compiled.code, { ...jsxRuntime, baseUrl: window.location.href });
}

function mdxModule(source: string) {
	const module = mdxModules.get(source) ?? fetchMdxModule(source);
	mdxModules.set(source, module);

	return module;
}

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
		if (!problem) return this.props.children;

		return (
			<span className="font-code text-base text-sred">{problem.message}</span>
		);
	}
}

function Content({ source, isInline }: { source: string; isInline: boolean }) {
	const { default: renderContent } = use(mdxModule(source));

	return renderContent({
		components: {
			...markdownComponents,
			...blogComponents,
			...(isInline && inlineComponents),
		},
	});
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
	const shownSource = useDeferredValue(source);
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

	return (
		<Wrapper
			className={isInline ? "cursor-text" : "group relative flow-root"}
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
				<ProblemBoundary source={shownSource}>
					<Suspense>
						<Content source={shownSource} isInline={isInline} />
					</Suspense>
				</ProblemBoundary>
			</Wrapper>
			{isComponent && (
				<div className="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
					{tag in blogComponents && (
						<button
							type="button"
							aria-label={isCodeOpen ? "close the code" : "open the code"}
							title={isCodeOpen ? "close the code" : "open the code"}
							className={TOOL_CLASS}
							onClick={() => onCode(isCodeOpen ? null : tag)}
						>
							<Icon variant="code" />
						</button>
					)}
					<button
						type="button"
						aria-label="edit this component"
						title="edit the tag"
						className={TOOL_CLASS}
						onMouseDown={(event) => {
							event.preventDefault();
							edit(event.currentTarget);
						}}
					>
						<Icon variant="pen" />
					</button>
				</div>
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

export const RenderedMdx = ({ source }: { source: string }) => (
	<ProblemBoundary source={source}>
		<Suspense>
			<Content source={source} isInline={false} />
		</Suspense>
	</ProblemBoundary>
);

export default memo(MdxBlock);
