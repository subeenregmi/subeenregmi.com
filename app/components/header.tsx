import Icon from "./icon";
import Links from "./links";
import ThemeToggle from "./themeToggle";

export default function Header() {
	return (
		<header className="pt-safe">
			<div className="flex justify-between items-center gap-4 text-xl md:text-2xl px-3 md:px-4 pt-2">
				<Links
					links={[
						{
							content: <Icon variant="stickman" className="h-10 md:h-15" />,
							label: "home",
							url: "/",
						},
					]}
					className="inline-flex items-center justify-center min-h-10 min-w-10"
				/>
				<ThemeToggle />
			</div>
		</header>
	);
}
