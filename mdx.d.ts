declare module "*.mdx" {
	export type BlogUri = "attention-explained";

	export type BlogMetadata = {
		title: string;
		uri: BlogUri;
		description: string;
		estimated: string;
		date: Date;
	};

	export const metadata: BlogMetadata;
}
