import {
	BiLogoCPlusPlus,
	BiLogoFlask,
	BiLogoJava,
	BiLogoMongodb,
	BiLogoPostgresql,
	BiLogoTailwindCss,
	BiLogoTypescript,
	BiLogoVuejs,
} from "react-icons/bi";
import { BsLink } from "react-icons/bs";
import { DiGoogleCloudPlatform } from "react-icons/di";
import { FaCheck, FaDocker, FaGitAlt, FaYoutube } from "react-icons/fa";
import {
	FaEye,
	FaEyeSlash,
	FaGithub,
	FaGolang,
	FaLinkedinIn,
	FaPen,
	FaReact,
	FaRust,
	FaXTwitter,
} from "react-icons/fa6";
import { FiCheck, FiMapPin } from "react-icons/fi";
import { GoArrowRight } from "react-icons/go";
import { GrMysql } from "react-icons/gr";
import { HiOutlineExternalLink } from "react-icons/hi";
import {
	IoCodeSlash,
	IoLaptopOutline,
	IoLogoPython,
	IoSchoolOutline,
} from "react-icons/io5";
import { LuBinary, LuCopy, LuCopyCheck, LuDot } from "react-icons/lu";
import {
	SiDjango,
	SiFastapi,
	SiGnubash,
	SiHaskell,
	SiLaravel,
	SiLua,
	SiNextdotjs,
	SiNixos,
	SiNumpy,
	SiOpencv,
	SiPhp,
	SiPulumi,
	SiPytorch,
	SiRedis,
	SiSolidity,
	SiSqlite,
} from "react-icons/si";
import { TbBrandReactNative, TbHexagonLetterCFilled } from "react-icons/tb";
import StickmanUrl from "@/assets/stickman.svg";
import { cn } from "@/utils";

const IconVariantMap = {
	github: FaGithub,
	locationPin: FiMapPin,
	educationHat: IoSchoolOutline,
	code: IoCodeSlash,
	laptop: IoLaptopOutline,
	python: IoLogoPython,
	go: FaGolang,
	cPlusPlus: BiLogoCPlusPlus,
	c: TbHexagonLetterCFilled,
	postgresql: BiLogoPostgresql,
	mysql: GrMysql,
	typescript: BiLogoTypescript,
	react: FaReact,
	tailwind: BiLogoTailwindCss,
	flask: BiLogoFlask,
	vue: BiLogoVuejs,
	lua: SiLua,
	java: BiLogoJava,
	assembly: LuBinary,
	bash: SiGnubash,
	gcp: DiGoogleCloudPlatform,
	git: FaGitAlt,
	docker: FaDocker,
	redis: SiRedis,
	pulumi: SiPulumi,
	youtube: FaYoutube,
	twitter: FaXTwitter,
	linkedin: FaLinkedinIn,
	externalLink: HiOutlineExternalLink,
	haskell: SiHaskell,
	mongo: BiLogoMongodb,
	nix: SiNixos,
	rust: FaRust,
	php: SiPhp,
	solidity: SiSolidity,
	sqlite: SiSqlite,
	nextJs: SiNextdotjs,
	reactNative: TbBrandReactNative,
	laravel: SiLaravel,
	django: SiDjango,
	fastApi: SiFastapi,
	pyTorch: SiPytorch,
	numPy: SiNumpy,
	openCv: SiOpencv,
	arrowRight: GoArrowRight,
	tick: FiCheck,
	pen: FaPen,
	eye: FaEye,
	eyeSlash: FaEyeSlash,
	copy: LuCopy,
	copied: LuCopyCheck,
	stickman: true,
};

export type IconVariant = keyof typeof IconVariantMap;

export interface IconProps {
	variant: IconVariant;
	className?: string;
}

export default function Icon({ variant, className }: IconProps) {
	if (variant === "stickman") {
		return (
			<img
				alt=""
				src={StickmanUrl}
				className={cn("dark:invert", "h-15", className)}
			/>
		);
	}

	const IconComponent = IconVariantMap[variant];
	if (!IconComponent) return;

	return (
		<IconComponent
			aria-hidden
			className={cn("inline", className)}
			stroke="currentColor"
		/>
	);
}
