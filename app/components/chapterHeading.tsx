import {
	Children,
	isValidElement,
	type PropsWithChildren,
	type ReactNode,
	useState,
} from "react";
import { cn } from "@/utils";
import Icon from "./icon";

const chapterIndexRe = /^([\d.]+)\s+/;
const COPIED_MS = 2000;
const punctuationRe = /[,.?!-\s]/g;

function plainText(content: ReactNode): string {
	return Children.toArray(content)
		.map((child) =>
			isValidElement<PropsWithChildren>(child)
				? plainText(child.props.children)
				: child,
		)
		.join("");
}

export default function ChapterHeading({
	heading,
	props,
}: {
	heading: "h1" | "h2" | "h3";
	props: React.ComponentProps<"h1">;
}) {
	const [copied, setCopied] = useState<boolean>(false);

	const Heading = heading;

	const [firstChild, ...otherChildren] = Children.toArray(props.children);
	const leadingText = typeof firstChild === "string" ? firstChild : "";
	const chapterIndex = leadingText.match(chapterIndexRe)?.[1];

	const chapterTitle = chapterIndex
		? [leadingText.replace(chapterIndexRe, ""), ...otherChildren]
		: props.children;

	const sectionId = plainText(chapterTitle)
		.toLowerCase()
		.replaceAll(punctuationRe, "");

	return (
		<section
			id={sectionId !== "" ? sectionId : undefined}
			className={cn(
				Heading === "h3" ? "mt-[1.5em] mb-[0.4em]" : "mt-[1.8em] mb-[0.5em]",
				"scroll-mt-6 first:mt-0 [section+&]:mt-[0.8em]",
			)}
		>
			<Heading
				id={props.id}
				className={cn(
					Heading === "h1" && "text-3xl/8.5 md:text-[2.7rem]/12",
					Heading === "h2" && "text-[1.5625rem]/7.5 md:text-4xl",
					Heading === "h3" && "text-[1.3rem]/6.5 md:text-3xl",
					"font-heading font-bold",
				)}
			>
				<button
					type="button"
					title={copied ? "link copied" : "copy link to this section"}
					className="relative block w-fit text-left text-balance hover:text-ink-muted transition duration-150 ease-linear cursor-pointer"
					onClick={async () => {
						const sectionUrl = new URL(
							`#${encodeURIComponent(sectionId)}`,
							window.location.href,
						);

						await navigator.clipboard.writeText(sectionUrl.href);

						setCopied(true);
						setTimeout(() => setCopied(false), COPIED_MS);
					}}
				>
					<span
						aria-hidden
						className="absolute top-0 right-full flex h-[1lh] items-center whitespace-nowrap"
					>
						<span className="flex w-5 items-center justify-center text-[0.8em] text-ink-muted md:w-auto md:pr-3">
							{copied ? (
								<Icon
									variant="tick"
									className="text-[0.7em] translate-y-[0.2em]"
								/>
							) : (
								"#"
							)}
						</span>
						{chapterIndex && (
							<span className="max-lg:hidden pr-3">{chapterIndex}</span>
						)}
					</span>
					{chapterIndex && <span className="lg:sr-only">{chapterIndex} </span>}
					{chapterTitle}
				</button>
			</Heading>
		</section>
	);
}
