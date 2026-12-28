// Keep the existing API URL working for older Wortsel and FAZ clients.
const backend = "https://wortsel.tehes.workers.dev";
const paths = new Set(["/next", "/next-batch", "/stats", "/analyze"]);
const requestHeaders = [
	"Origin",
	"Content-Type",
	"Access-Control-Request-Method",
	"Access-Control-Request-Headers",
];
const responseHeaders = [
	"Content-Type",
	"Cache-Control",
	"Access-Control-Allow-Origin",
	"Access-Control-Allow-Methods",
	"Access-Control-Allow-Headers",
	"Vary",
];

function selectHeaders(source, names) {
	const headers = new Headers();
	for (const name of names) {
		if (source.has(name)) {
			headers.set(name, source.get(name));
		}
	}
	return headers;
}

Deno.serve(async (req) => {
	const url = new URL(req.url);
	if (!paths.has(url.pathname)) {
		return new Response("Not found", { status: 404 });
	}
	if (!["GET", "POST", "OPTIONS"].includes(req.method)) {
		return new Response("Method not allowed", { status: 405 });
	}

	// Never retry a result submission. D1 may already have counted it.
	try {
		const res = await fetch(backend + url.pathname + url.search, {
			method: req.method,
			headers: selectHeaders(req.headers, requestHeaders),
			body: req.method === "POST" ? req.body : null,
			redirect: "error",
		});
		if (!res.ok && res.status >= 500) {
			console.error("Wortsel Worker error", url.pathname, res.status);
		}
		const headers = selectHeaders(res.headers, responseHeaders);
		headers.set("X-Wortsel-Backend", "cloudflare");
		return new Response(res.body, { status: res.status, headers });
	} catch (error) {
		console.error("Unable to reach Wortsel Worker", error);
		return new Response("Bad gateway", { status: 502 });
	}
});
