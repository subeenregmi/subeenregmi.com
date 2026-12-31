import Icon from "./icon";
import Links from "./links";

export default function Title({
	title,
	subtitle,
}: {
	title: string;
	subtitle?: string;
}) {
	return (
		<div className="flex items-start justify-between gap-1 md:gap-4">
			<div className="flex flex-col justify-center">
				<h1 className="text-3xl/8.5 md:text-[3.25rem]/13 font-bold text-balance">
					{title}
				</h1>
				{subtitle && (
					<p className="text-lg/6 md:text-xl/7 text-ink-soft text-balance">
						{subtitle}
					</p>
				)}
			</div>
			<Links
				className="inline-flex shrink-0 justify-end min-h-11 min-w-11"
				links={[
					{
						content: <Icon variant="stickman" className="h-10 md:h-12" />,
						label: "home",
						url: "/",
					},
				]}
			/>
		</div>
	);
}
