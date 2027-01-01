import { Link, type LinkProps } from "react-router";

interface BlogEntryProps extends Pick<LinkProps, "reloadDocument"> {
	title: string;
	label: string;
	description?: string;
	url: string;
}

export default function BlogEntry({
	title,
	label,
	description,
	url,
	reloadDocument,
}: BlogEntryProps) {
	return (
		<div className="mb-8">
			<div className="text-[1.375rem]/6 md:text-2xl/7 flex justify-between gap-4">
				<Link to={url} viewTransition reloadDocument={reloadDocument}>
					<div className="text-balance hover:text-ink-muted">
						<p>{title}</p>
					</div>
				</Link>
				<p className="text-lg/6 md:text-xl/7 italic text-ink-muted whitespace-nowrap">
					{label}
				</p>
			</div>
			<p className="text-lg/5.5 md:-mt-0.5 md:text-xl/6 text-ink-muted text-pretty">
				{description}
			</p>
		</div>
	);
}
