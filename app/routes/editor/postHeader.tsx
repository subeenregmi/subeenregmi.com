import { cn } from "@/utils";
import { type PostPage, pageUrl } from "./postPages";
import type { Post } from "./posts.server";
import { SAVED } from "./usePost";
import VisibilityToggle from "./visibilityToggle";

const focusOn = (selector: string) =>
	document.querySelector<HTMLElement>(selector)?.focus();

interface LineFieldProps {
	label: string;
	value: string;
	className: string;
	onChange: (value: string) => void;
	onEnter: () => void;
}

const LineField = ({
	label,
	value,
	className,
	onChange,
	onEnter,
}: LineFieldProps) => (
	<textarea
		aria-label={label}
		placeholder={label}
		rows={1}
		className={cn(
			"block w-full -my-[0.25em] py-[0.25em] resize-none field-sizing-content bg-transparent outline-none placeholder:text-ink-muted",
			className,
		)}
		value={value}
		onChange={({ target }) => onChange(target.value.replaceAll("\n", " "))}
		onKeyDown={(event) => {
			if (event.key !== "Enter") return;

			event.preventDefault();
			onEnter();
		}}
	/>
);

interface PostHeaderProps {
	page: PostPage;
	post: Post;
	status: string;
	problem: string;
	onChange: (changes: Partial<Post>) => void;
	onOpen: (page: PostPage) => void;
}

export default function PostHeader({
	page,
	post,
	status,
	problem,
	onChange,
	onOpen,
}: PostHeaderProps) {
	const message = problem || status;
	const fitsBar = message === "" || message === SAVED;

	const pageLink = (
		linked: PostPage,
		label: string = linked,
		isCurrent = linked === page,
	) => (
		<a
			href={pageUrl(linked, post.uri)}
			aria-current={isCurrent ? "page" : undefined}
			className="hover:text-ink aria-[current]:text-ink aria-[current]:underline underline-offset-[2.5px]"
			onMouseDown={(event) => event.preventDefault()}
			onClick={(event) => {
				event.preventDefault();
				if (linked !== page) onOpen(linked);
			}}
		>
			{label}
		</a>
	);

	return (
		<>
			<LineField
				label="title"
				value={post.title}
				className="text-3xl/8.5 md:text-[3.25rem]/13 font-bold"
				onChange={(title) => onChange({ title })}
				onEnter={() => focusOn("[aria-label=description]")}
			/>
			<LineField
				label="description"
				value={post.description}
				className="text-lg/6 md:text-xl/7 text-ink-soft"
				onChange={(description) => onChange({ description })}
				onEnter={() => focusOn("[aria-label=post]")}
			/>
			<div className="sticky top-0 z-10 mt-1 py-2 bg-page flex flex-wrap md:flex-nowrap items-baseline gap-x-3 font-code text-sm text-ink-muted">
				{pageLink("edit", "blog", page !== "refs")}
				{pageLink("refs")}
				<label className="flex grow shrink-0 min-w-36">
					/blog/
					<input
						aria-label="url"
						className="w-0 grow bg-transparent outline-none text-ink-soft"
						value={post.uri}
						onChange={({ target }) => onChange({ uri: target.value })}
					/>
				</label>
				<input
					type="date"
					aria-label="date"
					className="bg-transparent outline-none"
					required
					value={post.date}
					onChange={({ target }) => {
						if (target.value) onChange({ date: target.value });
					}}
				/>
				<output
					className={cn(
						fitsBar
							? "w-[5ch] shrink-0"
							: "absolute inset-x-0 top-full pb-2 bg-page truncate hover:whitespace-normal",
						problem && "text-sred",
					)}
					title={message}
				>
					{message}
				</output>
				<VisibilityToggle
					isHidden={post.hidden}
					onToggle={() => onChange({ hidden: !post.hidden })}
				/>
				{pageLink("edit")}
				{pageLink("code")}
				{pageLink("view")}
			</div>
			<hr className="mt-4 mb-6" />
		</>
	);
}
