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
import type { RenderedBlock } from "./renderedBlocks";
import { shownElements } from "./spacing";

const COMPONENT_PATTERN = /^<[A-Z]/;
const CONTROLS = "a, button, input, select, summary, textarea";

const blockComponents = { ...markdownComponents, ...blogComponents };
const inlineComponents = {
	...blockComponents,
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
		components: isInline ? inlineComponents : blockComponents,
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
	onResize,
}: Pick<RenderedBlock, "source" | "isInline" | "edit"> & {
	onResize: () => void;
}) {
	const shownSource = useDeferredValue(source);
	const Wrapper = isInline ? "span" : "div";
	const content = useRef<HTMLDivElement & HTMLSpanElement>(null);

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

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [isInline, onResize]);

	const isComponent = COMPONENT_PATTERN.test(source);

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
				<button
					type="button"
					aria-label="edit this component"
					className="absolute top-1 right-1 inline-flex items-center justify-center size-9 rounded-md bg-surface-1 text-sm text-ink-muted opacity-0 hover:text-ink group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
					onMouseDown={(event) => {
						event.preventDefault();
						edit(event.currentTarget);
					}}
				>
					<Icon variant="pen" />
				</button>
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
