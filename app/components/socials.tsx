import Icon from "./icon";
import Links from "./links";

export default function Socials() {
	return (
		<Links
			className="inline-flex items-center justify-center min-h-11 min-w-11"
			links={[
				{
					content: <Icon variant="youtube" />,
					label: "youtube",
					url: "https://www.youtube.com/channel/UCLlTDBQpUxOMOEuCNDWVMOQ",
					external: true,
				},
				{
					content: <Icon variant="twitter" />,
					label: "x",
					url: "https://x.com/subeenregmi",
					external: true,
				},
				{
					content: <Icon variant="linkedin" />,
					label: "linkedin",
					url: "https://www.linkedin.com/in/subeenregmi",
					external: true,
				},
				{
					content: <Icon variant="github" />,
					label: "github",
					url: "https://github.com/subeenregmi",
					external: true,
				},
			]}
		/>
	);
}
