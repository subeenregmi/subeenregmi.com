const MAX_TRIES = 5;
const RETRY_MS = 250;

export async function fetchJsonOrFail(url: string, options?: RequestInit) {
	for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
		const response = await fetch(url, options);
		const isJson = response.headers.get("Content-Type")?.includes("json");

		if (isJson) {
			const result = await response.json();
			if (!response.ok) throw new Error(result.message);

			return result;
		}

		await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
	}

	throw new Error("the site has an error, open /blogs to see it");
}
