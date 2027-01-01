export const openPostUri = () =>
	window.location.pathname.split("/").at(2) ?? "";
