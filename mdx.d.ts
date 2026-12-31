declare module "*.mdx" {
	export type BlogMetadata = {
		title: string;
		description: string;
		date: Date;
	};

	export const metadata: BlogMetadata;
}
