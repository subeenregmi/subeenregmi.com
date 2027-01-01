import Icon from "@/components/icon";

interface VisibilityToggleProps {
	isHidden: boolean;
	onToggle: () => void;
}

export default function VisibilityToggle({
	isHidden,
	onToggle,
}: VisibilityToggleProps) {
	const label = isHidden
		? "hidden, show this post on the public site"
		: "public, hide this post from the public site";

	return (
		<button
			type="button"
			aria-label={label}
			title={label}
			className="cursor-pointer hover:text-ink"
			onClick={onToggle}
		>
			<Icon variant={isHidden ? "eyeSlash" : "eye"} />
		</button>
	);
}
