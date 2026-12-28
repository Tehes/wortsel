import curatedJson from "../data/curated_words.json";
import additionalJson from "../data/additional_words.json";

// Workers Builds packages both lists as text modules.
const curatedWords = normalizeList(curatedJson);
const candidateWords = [...new Set([...curatedWords, ...normalizeList(additionalJson)])];

export function normalizeWord(word) {
	return word.trim().toUpperCase().normalize("NFC");
}

function normalizeList(json) {
	return [...new Set(JSON.parse(json).map(normalizeWord).filter((word) => word.length === 5))];
}

const PATTERN_SIZE = 243;
const POW3 = [1, 3, 9, 27, 81];

// Recalculate with getEntropyRange(curatedWords, candidateWords, new Uint16Array(PATTERN_SIZE)).
const OPENING_RANGE = {
	wordListVersion: "2026-09-08-v2",
	min: 1.9331875889346424,
	max: 5.870773417017802,
};

const clampScore = (value) => {
	if (!Number.isFinite(value)) {
		return 0;
	}
	return Math.max(0, Math.min(100, value));
};

const computePatternCode = (guess, solution) => {
	const tempSolution = solution.split("");
	const result = [0, 0, 0, 0, 0];

	for (let i = 0; i < 5; i++) {
		if (guess[i] === tempSolution[i]) {
			result[i] = 2;
			tempSolution[i] = "";
		}
	}

	for (let i = 0; i < 5; i++) {
		if (result[i] !== 0) {
			continue;
		}
		const index = tempSolution.indexOf(guess[i]);
		if (index !== -1) {
			result[i] = 1;
			tempSolution[index] = "";
		}
	}

	let code = 0;
	for (let i = 0; i < 5; i++) {
		code += result[i] * POW3[i];
	}

	return code;
};

function filterHardModeCandidates(candidates, guess, code) {
	const pattern = [];
	const present = new Set();
	for (let i = 0; i < 5; i++) {
		const status = code % 3;
		code = Math.floor(code / 3);
		pattern.push(status);
		// A gray duplicate does not exclude a letter marked green or yellow elsewhere.
		if (status !== 0) {
			present.add(guess[i]);
		}
	}

	return candidates.filter((word) => {
		for (let i = 0; i < 5; i++) {
			const letter = guess[i];
			if (pattern[i] === 2 && word[i] !== letter) {
				return false;
			}
			if (pattern[i] === 1 && word[i] === letter) {
				return false;
			}
			if (word.includes(letter) !== present.has(letter)) {
				return false;
			}
		}
		return true;
	});
}

const countBuckets = (remaining, guess, bucket) => {
	bucket.fill(0);
	for (let i = 0; i < remaining.length; i++) {
		const code = computePatternCode(guess, remaining[i]);
		bucket[code] += 1;
	}
};

const entropy = (bucket, n) => {
	let h = 0;
	for (let i = 0; i < PATTERN_SIZE; i++) {
		if (bucket[i] > 0) {
			const p = bucket[i] / n;
			h -= p * Math.log2(p);
		}
	}
	return h;
};

// Each letter contributes independently to the pattern, including repeated letters.
// Share its scores across guesses with the same positions, e.g. E in ECKEN and EILEN.
function buildPatternIndex() {
	const rows = new Map();
	const byWord = new Map();
	const empty = new Uint8Array(curatedWords.length);
	for (const word of candidateWords) {
		const parts = [];
		for (const letter of new Set(word)) {
			const key = word.split("").map((c) => c === letter ? c : "-").join("");
			if (!rows.has(key)) {
				const codes = new Uint8Array(curatedWords.length);
				for (let i = 0; i < curatedWords.length; i++) {
					if (curatedWords[i].includes(letter)) {
						codes[i] = computePatternCode(key, curatedWords[i]);
					}
				}
				rows.set(key, codes);
			}
			parts.push(rows.get(key));
		}
		while (parts.length < 5) {
			parts.push(empty);
		}
		byWord.set(word, parts);
	}
	return byWord;
}

const patternIndex = buildPatternIndex();
const solutionIndex = new Map(curatedWords.map((word, i) => [word, i]));
const recentRanges = new Map();

function getEntropyRange(solutions, candidates, bucket) {
	const n = solutions.length;
	const indexes = solutions.map((word) => solutionIndex.get(word));
	// Only normal mode always has the same guess pool for a given set of solutions.
	const key = candidates === candidateWords ? indexes.join(",") : null;
	if (key && recentRanges.has(key)) {
		return recentRanges.get(key);
	}

	const terms = new Float64Array(n + 1);
	let perfect = 0;
	for (let i = 1; i <= n; i++) {
		terms[i] = -(i / n) * Math.log2(i / n);
		perfect += terms[1];
	}
	let min = Infinity;
	let max = -Infinity;
	for (const word of candidates) {
		const [a, b, c, d, e] = patternIndex.get(word);
		bucket.fill(0);
		for (let i = 0; i < n; i++) {
			const j = indexes[i];
			bucket[a[j] + b[j] + c[j] + d[j] + e[j]]++;
		}
		let value = 0;
		for (let i = 0; i < PATTERN_SIZE; i++) {
			value += terms[bucket[i]];
		}
		min = Math.min(min, value);
		max = Math.max(max, value);
		// Both extremes are known once one guess groups all solutions and another separates them.
		if (min === 0 && max === perfect) {
			break;
		}
	}
	const range = { min, max };
	if (key) {
		if (recentRanges.size >= 256) {
			recentRanges.delete(recentRanges.keys().next().value);
		}
		recentRanges.set(key, range);
	}
	return range;
}

export function analyzeGame(guesses, patterns, hardMode) {
	let remainingSolutions = curatedWords;
	let guessCandidates = candidateWords;
	const luckScores = [];
	const efficiencyScores = [];
	const bucket = new Uint16Array(PATTERN_SIZE);

	for (let i = 0; i < guesses.length; i++) {
		const guess = guesses[i];
		const observed = patterns[i];
		const n = remainingSolutions.length;
		if (!n) {
			return { error: "no candidates" };
		}

		countBuckets(remainingSolutions, guess, bucket);
		const expectedBucket = bucket.reduce((sum, count) => sum + count * count, 0) / n;
		const luck = 50 + 50 * (expectedBucket - bucket[observed]) / expectedBucket;
		luckScores.push(clampScore(luck));

		// A forced solution only affects efficiency if the player misses it.
		if (n === 1) {
			if (guess !== remainingSolutions[0]) {
				efficiencyScores.push(0);
			}
		} else {
			const guessEntropy = entropy(bucket, n);
			const { min, max } = i === 0
				? OPENING_RANGE
				: getEntropyRange(remainingSolutions, guessCandidates, bucket);
			if (max !== min) {
				efficiencyScores.push(clampScore(100 * (guessEntropy - min) / (max - min)));
			}
		}

		if (i < guesses.length - 1) {
			remainingSolutions = remainingSolutions.filter(
				(solution) => computePatternCode(guess, solution) === observed,
			);
			if (hardMode) {
				guessCandidates = filterHardModeCandidates(guessCandidates, guess, observed);
			}
		}
	}

	const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
	return {
		E: Math.round(average(efficiencyScores)),
		L: Math.round(average(luckScores)),
	};
}
