// Read-only checks against the selected Worker. The score fixtures use word list 2026-09-08-v2.
const base = Deno.args.includes("--production")
	? "https://wortsel.tehes.workers.dev"
	: "https://wortsel-test.tehes.workers.dev";
const origin = "https://tehes.github.io";

async function check(path, options = {}, expected = 200) {
	const response = await fetch(base + path, { headers: { Origin: origin }, ...options });
	if (response.status !== expected) {
		throw new Error(`${path} returned HTTP ${response.status} instead of ${expected}`);
	}
	if (expected === 200) {
		if (response.headers.get("Access-Control-Allow-Origin") !== origin) {
			throw new Error(`Missing CORS header on ${path}`);
		}
		return await response.json();
	}
	await response.body?.cancel();
}

async function main() {
	const health = await check("/health");
	if (!health.ok) {
		throw new Error("Health check failed");
	}
	await check("/health", { headers: {} }, 403);
	await check("/stats", { method: "OPTIONS" }, 204);

	const single = await check("/next");
	const batch = await check("/next-batch");
	if (
		single.word.length !== 5 || single.candidates < 1 || batch.candidates < 50 ||
		batch.words.length !== 50 || new Set(batch.words).size !== 50
	) {
		throw new Error("Invalid word selection");
	}
	const stats = await check("/stats?solution=" + encodeURIComponent(single.word));
	if (Object.values(stats.counts).reduce((sum, count) => sum + count, 0) !== stats.total) {
		throw new Error("Inconsistent word counters");
	}

	for (const hardMode of [false, true]) {
		const scores = await check("/analyze", {
			method: "POST",
			headers: { Origin: origin, "Content-Type": "application/json" },
			body: JSON.stringify({
				guesses: ["STEIN", "START", "STADT", "STAAT"],
				patterns: [8, 188, 188, 242],
				hardMode,
			}),
		});
		if (scores.E !== (hardMode ? 89 : 83) || scores.L !== 65) {
			throw new Error("Analysis differs from the Deno reference");
		}
	}
	// This opening leaves 674 possible solutions and used to hit the Worker CPU limit.
	const wide = await check("/analyze", {
		method: "POST",
		headers: { Origin: origin, "Content-Type": "application/json" },
		body: JSON.stringify({
			guesses: ["HOBBY", "FUCHS", "KURVE", "ANGEL"],
			patterns: [0, 0, 81, 242],
			hardMode: false,
		}),
	});
	if (wide.E !== 57 || wide.L !== 32) {
		throw new Error("Analysis of a large solution pool differs from the Deno reference");
	}
	console.log("Worker checks passed without writing game results.");
}

await main();
