export default function BackToEditor({ uri }: { uri: string }) {
	return (
		<a
			href={`/editor/${uri}`}
			className="fixed top-0 md:top-2 left-3 z-10 bg-page px-2 py-1 font-code text-sm text-ink-muted hover:text-ink underline underline-offset-[2.5px]"
		>
			← back to editor
		</a>
	);
}
