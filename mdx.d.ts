declare module "*.mdx" {
	export type BlogMetadata = {
		title: string;
		description: string;
		date: Date;
		hidden?: boolean;
	};

	export const metadata: BlogMetadata;
}
