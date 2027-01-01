import { Link, type LinkProps } from "react-router";
import { cn } from "@/utils";
import Icon from "./icon";

export interface LinkInterface {
	content: any;
	label?: string;
	url: string;
	external?: boolean;
	externalIcon?: boolean;
}

export interface LinksProps {
	links?: LinkInterface[];
	className?: string;
}

export function StyledLink({
	className,
	url,
	external,
	children,
	externalIcon,
	...props
}: Omit<LinkProps, "to"> & {
	externalIcon?: boolean;
	url: string;
	external?: boolean;
}) {
	return (
		<Link
			{...props}
			className={cn(
				"text-ink-muted",
				"underline",
				"underline-offset-[2.5px]",
				"transition",
				"duration-150",
				"ease-linear",
				"hover:text-ink-soft",
				// Touch devices never hover, so the dim resting colour would be
				// all they ever see. Give them the lit colour and a tap state.
				"touch:text-ink-soft",
				"active:opacity-60",
				"touch-manipulation",
				"cursor-pointer",
				className,
			)}
			to={url}
			viewTransition={!external && !url.startsWith("#")}
			target={external ? "_blank" : "_self"}
		>
			{children}
			{externalIcon && <Icon className="text-sm ml-1" variant="externalLink" />}
		</Link>
	);
}

export default function Links({ links, className }: LinksProps) {
	return links?.map(({ content, label, url, external, externalIcon }) => (
		<StyledLink
			key={url}
			aria-label={label}
			url={url}
			external={external}
			className={className}
			externalIcon={externalIcon}
		>
			{content}
		</StyledLink>
	));
}
