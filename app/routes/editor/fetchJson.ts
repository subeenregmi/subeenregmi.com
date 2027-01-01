export async function fetchJsonOrFail(url: string, options?: RequestInit) {
	const response = await fetch(url, options);
	const isJson = response.headers.get("Content-Type")?.includes("json");
	if (!isJson) throw new Error("the site has an error, open /blogs to see it");

	const result = await response.json();
	if (!response.ok) throw new Error(result.message);

	return result;
}
