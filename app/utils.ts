import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const PUNCTUATION_PATTERN = /[,.?!-\s]/g;

export const sectionIdOf = (title: string) =>
	title.toLowerCase().replaceAll(PUNCTUATION_PATTERN, "");

export const formatDate = (data: Date) =>
	data.toLocaleString("en-GB", {
		dateStyle: "medium",
		timeZone: "UTC",
	});
