export async function fetchJsonOrFail(url: string, options?: RequestInit) {
	const response = await fetch(url, options);
	const result = await response.json();
	if (!response.ok) throw new Error(result.message);

	return result;
}
