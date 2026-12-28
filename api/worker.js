import { analyzeGame, normalizeWord } from "./analysis.js";

const allowedOrigins = new Set([
	"https://tehes.github.io",
	"http://127.0.0.1:5500",
	"https://faz-sta.fastconnect.ai",
	"https://www.testfaz.net",
	"https://www.faz.net",
]);

// Sample across the entire boundary tier, including ties beyond the requested limit.
const nextQuery = `
	SELECT MIN(total) AS lowest, json_group_array(word) AS choices
	FROM words
	WHERE active = 1 AND total <= (
		SELECT MAX(total) FROM (
			SELECT total FROM words WHERE active = 1 ORDER BY total LIMIT ?1
		)
	)
`;

function reply(origin, body, status = 200) {
	const headers = new Headers({
		"Cache-Control": "no-store",
		"Access-Control-Allow-Methods": "GET,POST,OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type",
		"Vary": "Origin",
	});
	if (allowedOrigins.has(origin)) {
		headers.set("Access-Control-Allow-Origin", origin);
	}
	if (body === null) {
		return new Response(null, { status, headers });
	}
	return Response.json(body, { status, headers });
}

async function nextWords(db, origin, batch) {
	const limit = batch ? 50 : 1;
	const { lowest: total, choices } = await db.prepare(nextQuery).bind(limit).first();
	const words = JSON.parse(choices);
	const candidates = words.length;
	if (!candidates) {
		return reply(origin, null, 204);
	}

	// Shuffle only the requested prefix to avoid sorting and recounting the pool in D1.
	const size = Math.min(limit, candidates);
	for (let i = 0; i < size; i++) {
		const j = i + Math.floor(Math.random() * (candidates - i));
		[words[i], words[j]] = [words[j], words[i]];
	}
	if (batch) {
		return reply(origin, { words: words.slice(0, size), total, candidates });
	}
	return reply(origin, { word: words[0], total, candidates });
}

function distribution(row) {
	return {
		total: row.total,
		counts: {
			"1": row.tries1,
			"2": row.tries2,
			"3": row.tries3,
			"4": row.tries4,
			"5": row.tries5,
			"6": row.tries6,
			fail: row.fail,
		},
	};
}

async function recordResult(db, origin, body) {
	const word = typeof body.solution === "string" ? normalizeWord(body.solution) : "";
	if (word.length !== 5) {
		return reply(origin, { error: "bad solution" }, 400);
	}

	// Only the fixed counter names can enter the SQL statement.
	const attempt = String(body.attempts);
	const column = /^[1-6]$/.test(attempt) ? `tries${attempt}` : "fail";
	const row = await db.prepare(`
		UPDATE words SET total = total + 1, ${column} = ${column} + 1,
			updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
		WHERE word = ?1 RETURNING *
	`).bind(word).first();
	if (!row) {
		return reply(origin, { error: "bad solution" }, 400);
	}
	return reply(origin, { ok: true, stats: distribution(row) });
}

async function readStats(db, origin, params) {
	if (params.get("all")) {
		const { results } = await db.prepare(
			"SELECT * FROM words WHERE total > 0 ORDER BY word",
		).all();
		let lastUpdate = null;
		const entries = results.map((row) => {
			if (!lastUpdate || row.updated_at > lastUpdate) {
				lastUpdate = row.updated_at;
			}
			return { key: ["w", row.word], value: distribution(row) };
		});
		return reply(origin, { count: entries.length, lastUpdate, entries });
	}

	const word = normalizeWord(params.get("solution") ?? "");
	if (word.length !== 5) {
		return reply(origin, { error: "bad solution" }, 400);
	}
	const row = await db.prepare(`
		SELECT words.*, (SELECT MAX(updated_at) FROM words) AS lastUpdate
		FROM (SELECT ?1 AS solution) LEFT JOIN words ON word = solution
	`).bind(word).first();
	const stats = row.word
		? distribution(row)
		: { total: 0, counts: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, fail: 0 } };
	return reply(origin, { ...stats, lastUpdate: row.lastUpdate });
}

function analyze(origin, { guesses, patterns, hardMode }) {
	if (
		!Array.isArray(guesses) || !Array.isArray(patterns) || guesses.length === 0 ||
		guesses.length > 6 || guesses.length !== patterns.length
	) {
		return reply(origin, { error: "bad payload" }, 400);
	}
	const words = guesses.map((guess) => typeof guess === "string" ? normalizeWord(guess) : "");
	if (words.some((word) => word.length !== 5)) {
		return reply(origin, { error: "bad guess" }, 400);
	}
	const codes = patterns.map(Number);
	if (codes.some((code) => !Number.isInteger(code) || code < 0 || code >= 243)) {
		return reply(origin, { error: "bad pattern" }, 400);
	}
	const result = analyzeGame(words, codes, hardMode === true);
	return reply(origin, result, result.error ? 400 : 200);
}

async function route(request, db, origin) {
	const { pathname, searchParams } = new URL(request.url);
	const method = request.method;
	if (!allowedOrigins.has(origin) && (origin || method !== "GET" || pathname === "/health")) {
		return reply(origin, { error: "origin not allowed" }, 403);
	}
	if (method === "OPTIONS") {
		return reply(origin, null, 204);
	}
	if (method === "GET") {
		if (pathname === "/health") {
			return reply(origin, { ok: true });
		}
		if (pathname === "/next" || pathname === "/next-batch") {
			return nextWords(db, origin, pathname === "/next-batch");
		}
		if (pathname === "/stats") {
			return readStats(db, origin, searchParams);
		}
	}
	if (method === "POST" && (pathname === "/stats" || pathname === "/analyze")) {
		const type = request.headers.get("Content-Type") ?? "";
		if (!type.toLowerCase().startsWith("application/json")) {
			return reply(origin, { error: "content-type must be application/json" }, 415);
		}
		const body = await request.json().catch(() => null);
		if (!body || typeof body !== "object") {
			return reply(origin, { error: "bad payload" }, 400);
		}
		if (pathname === "/analyze") {
			return analyze(origin, body);
		}
		return recordResult(db, origin, body);
	}
	const known = ["/health", "/stats", "/next", "/next-batch", "/analyze"].includes(pathname);
	return reply(origin, { error: known ? "method not allowed" : "not found" }, known ? 405 : 404);
}

export default {
	async fetch(request, env) {
		const origin = request.headers.get("Origin");
		try {
			return await route(request, env.DB, origin);
		} catch (error) {
			console.error("Worker request failed", error);
			return reply(origin, { error: "internal error" }, 500);
		}
	},
};
