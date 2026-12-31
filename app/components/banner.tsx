import Icon, { type IconVariant } from "./icon";

export interface BannerProps {
	text?: string;
	icon?: IconVariant;
}

export default function Banner({ text, icon }: BannerProps) {
	return (
		<div className="spotlight-item border border-spotlight-line text-spotlight-line rounded-md grow whitespace-nowrap text-center leading-normal">
			<p className="font-blocks font-bold m-[0.25em] text-spotlight-text">
				<Icon
					className="-mt-[0.125em] pr-[0.125em]"
					variant={icon ?? "python"}
				/>
				{text}
			</p>
		</div>
	);
}
