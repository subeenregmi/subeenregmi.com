import { type ComponentProps, useState } from "react";
import Icon from "./icon";

const COPIED_MS = 2000;

export default function CodeBlock(
	props: ComponentProps<"pre"> & { "data-copy"?: string },
) {
	const [copied, setCopied] = useState<boolean>(false);

	const copyText = props["data-copy"];
	if (copyText === undefined) return <pre {...props} />;

	return (
		<div className="relative mt-[0.5em] mb-[1.8em] overflow-hidden rounded-[10px] border border-line bg-code">
			<pre {...props} />
			<button
				type="button"
				aria-label={copied ? "copied" : "copy code"}
				className="absolute top-0 right-0 inline-flex items-center justify-center h-12 w-11 text-lg text-ink-muted hover:text-ink transition duration-150 ease-linear active:opacity-60 cursor-pointer"
				onClick={async () => {
					await navigator.clipboard.writeText(copyText);

					setCopied(true);
					setTimeout(() => setCopied(false), COPIED_MS);
				}}
			>
				<Icon variant={copied ? "copied" : "copy"} />
			</button>
		</div>
	);
}
