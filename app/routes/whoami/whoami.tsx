import Banner, { type BannerProps } from "@/components/banner";
import Header from "@/components/header";
import Icon from "@/components/icon";
import Links from "@/components/links";
import Socials from "@/components/socials";
import SpotlightContainer from "@/components/spotlight";
import TextBlock from "@/components/textblock";

const TECHNOLOGY_ROWS: BannerProps[][] = [
	[
		{ text: "C", icon: "c" },
		{ text: "C++", icon: "cPlusPlus" },
		{ text: "RUST", icon: "rust" },
		{ text: "GO", icon: "go" },
		{ text: "NASM", icon: "assembly" },
	],
	[
		{ text: "PYTHON", icon: "python" },
		{ text: "TYPESCRIPT", icon: "typescript" },
		{ text: "LUA", icon: "lua" },
		{ text: "BASH", icon: "bash" },
	],
	[
		{ text: "PHP", icon: "php" },
		{ text: "HASKELL", icon: "haskell" },
		{ text: "NIX", icon: "nix" },
		{ text: "SOLIDITY", icon: "solidity" },
	],
	[
		{ text: "JAVA", icon: "java" },
		{ text: "REACT", icon: "react" },
		{ text: "VUE", icon: "vue" },
		{ text: "TAILWIND", icon: "tailwind" },
	],
	[
		{ text: "NEXT.JS", icon: "nextJs" },
		{ text: "REACT NATIVE", icon: "reactNative" },
		{ text: "LARAVEL", icon: "laravel" },
	],
	[
		{ text: "DJANGO", icon: "django" },
		{ text: "FLASK", icon: "flask" },
		{ text: "FASTAPI", icon: "fastApi" },
		{ text: "GIN", icon: "go" },
	],
	[
		{ text: "PYTORCH", icon: "pyTorch" },
		{ text: "NUMPY", icon: "numPy" },
		{ text: "OPENCV", icon: "openCv" },
		{ text: "GCP", icon: "gcp" },
	],
	[
		{ text: "DOCKER", icon: "docker" },
		{ text: "PULUMI", icon: "pulumi" },
		{ text: "MYSQL", icon: "mysql" },
		{ text: "SQLITE", icon: "sqlite" },
	],
	[
		{ text: "GIT", icon: "git" },
		{ text: "POSTGRESQL", icon: "postgresql" },
		{ text: "MONGO", icon: "mongo" },
		{ text: "REDIS", icon: "redis" },
	],
];

export default function WhoAmI() {
	const bolded = (text: any) => (
		<span className="text-[1.5em]/[1.2] md:text-5xl font-bold md:text-center inline">
			{text}
		</span>
	);
	return (
		<div className="min-h-dvh pb-safe">
			<Header />
			<TextBlock className="flex flex-col justify-center items-center my-[5%] text-[clamp(1.0625rem,4.9vw,1.25rem)]">
				<h1 className="mb-2 text-center text-balance md:mb-4">
					hello! my name is {bolded("subeen regmi")}
					<span className="max-sm:hidden">, i am</span>
				</h1>
				<div className="w-full sm:w-fit text-[clamp(1.0625rem,4.55vw,1.25rem)] sm:text-2xl mb-2 max-sm:space-y-2">
					<p className="w-fit text-balance pl-[calc(1em+0.5rem)] -indent-[calc(1em+0.5rem)]">
						<Icon variant="locationPin" className="mr-2" />a{" "}
						<span className="font-bold text-sred">software engineer</span> based
						in reading, united kingdom
					</p>
					<p className="w-fit text-balance pl-[calc(1em+0.5rem)] -indent-[calc(1em+0.5rem)]">
						<Icon variant="educationHat" className="mr-2" />a{" "}
						<span className="font-bold text-sgreen">third year student</span> at
						the university of bath
					</p>
					<p className="w-fit text-balance pl-[calc(1em+0.5rem)] -indent-[calc(1em+0.5rem)]">
						<Icon variant="code" className="mr-2" />a current{" "}
						<span className="font-bold text-sblue">
							software engineering intern
						</span>{" "}
						at{" "}
						<Links
							className="whitespace-nowrap"
							links={[
								{
									content: "sparklayer b2b",
									url: "https://www.sparklayer.io/",
									external: true,
									externalIcon: true,
								},
							]}
						/>
					</p>
				</div>
				<h2 className="text-center text-balance">
					i have worked with the following {bolded("technologies")}
				</h2>
				<div className="@container my-4 w-full max-[359px]:w-[calc(100%+1.25rem)] md:mt-8">
					<SpotlightContainer className="mx-auto flex w-[23.75em] flex-col gap-[0.5em] text-[min(1rem,calc(100cqw/23.75))]">
						{TECHNOLOGY_ROWS.map((row) => (
							<div key={row[0].text} className="flex gap-[0.5em]">
								{row.map((technology) => (
									<Banner key={technology.text} {...technology} />
								))}
							</div>
						))}
					</SpotlightContainer>
				</div>
				<h2 className="text-center text-balance">
					you can {bolded("find me")} on any of these platforms
				</h2>
				<div className="flex flex-wrap justify-center items-center gap-4 mt-6 mb-8 text-3xl md:gap-6 md:text-4xl">
					<Socials />
				</div>
			</TextBlock>
		</div>
	);
}
