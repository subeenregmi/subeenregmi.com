import type { PropsWithChildren } from "react";
import Icon from "./icon";
import Links from "./links";
import Socials from "./socials";
import ThemeToggle from "./themeToggle";

interface BlogLayoutProps {
	sourceUrl?: string;
}

export default function BlogLayout({
	children,
	sourceUrl,
}: PropsWithChildren<BlogLayoutProps>) {
	return (
		<div className="flex min-h-dvh flex-col pt-safe pb-safe">
			<div className="mx-auto w-full max-w-[40.5rem] lg:max-w-[46.5rem] grow px-5 pt-8 md:pt-12">
				{children}
			</div>
			<footer className="flex flex-wrap justify-center items-center gap-1 mt-6 mb-6 text-xl md:gap-2">
				<Socials />
				{sourceUrl && (
					<Links
						className="inline-flex items-center justify-center min-h-11 min-w-11"
						links={[
							{
								content: <Icon variant="pen" className="text-[0.85em]" />,
								label: "view this post on github",
								url: sourceUrl,
								external: true,
							},
						]}
					/>
				)}
				<ThemeToggle />
			</footer>
		</div>
	);
}
