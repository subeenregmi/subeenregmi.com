import { useState } from "react";
import { useAbsoluteHashUrl } from "@/hooks/useAbsoluteUrl";
import { cn } from "@/utils";
import Icon from "./icon";

const sectionHeaderRe = /^((?<chapterIndex>[\d.]+)\s+)?(?<chapterTitle>.*)/;
const punctuationRe = /[,.?!-\s]/g;

function isString(content?: React.ReactNode): content is string {
	if (typeof content === "string" || content instanceof String) {
		return true;
	}
	return false;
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

	const { chapterIndex, chapterTitle } = isString(props.children)
		? (props.children.match(sectionHeaderRe)?.groups ?? {})
		: {};

	const sectionId =
		chapterTitle !== "" && chapterTitle !== undefined
			? chapterTitle.trim().toLowerCase().replaceAll(punctuationRe, "")
			: "";

	const sectionUrl = useAbsoluteHashUrl(sectionId);

	return (
		<section
			id={sectionId !== "" ? sectionId : undefined}
			className="my-4 first:mt-0"
		>
			<button
				type="button"
				onClick={async () => {
					if (sectionId !== "") {
						await navigator.clipboard.writeText(sectionUrl);
						setCopied(true);
					}
				}}
				onMouseLeave={() => {
					if (sectionId !== "") {
						setCopied(false);
					}
				}}
			>
				<div
					className={cn(
						Heading === "h1" && "text-4xl",
						Heading === "h2" && "text-3xl",
						Heading === "h3" && "text-2xl",
						"group relative flex items-baseline font-bold",
					)}
				>
					{chapterIndex && (
						<div className="inline md:absolute md:right-full md:pr-4">
							<Heading className="inline">{chapterIndex}</Heading>
						</div>
					)}
					{chapterTitle && (
						<Heading className="inline mr-2">{chapterTitle}</Heading>
					)}
					<Icon
						className="opacity-0 group-hover:opacity-100 transition-opacity text-xl"
						variant={copied ? "tick" : "link"}
					/>
				</div>
			</button>
		</section>
	);
}
