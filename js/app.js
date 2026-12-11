/* --------------------------------------------------------------------------------------------------
 * Imports & data sources
 ---------------------------------------------------------------------------------------------------*/
import additionalWords from "../data/additional_words.json" with { type: "json" };
import curatedWords from "../data/curated_words.json" with { type: "json" };

/* --------------------------------------------------------------------------------------------------
 * DOM references
 ---------------------------------------------------------------------------------------------------*/
const gameBoardEl = document.querySelector("main");
const keyboardElement = document.querySelector("#keyboard");
const restartButtons = document.querySelectorAll(".restart");
const shareBtn = document.querySelector("#shareChallengeButton");
const rowElements = document.querySelectorAll("main .row");
const modalElement = document.querySelector("aside.modal");
const headlineElement = document.querySelector("h1");
const howToIcon = document.querySelector("#howToIcon");
const howToSection = document.querySelector("#howTo");
const statsIcon = document.querySelector("#statsIcon");
const historyIcon = document.querySelector("#historyIcon");
const settingsIcon = document.querySelector("#settingsIcon");
const settingsSection = document.querySelector("#settings");
const statsSection = document.querySelector("#stats");
const personalStatsSection = document.querySelector("#personalStats");
const historySection = document.querySelector("#history");
const historyPosition = document.querySelector("#historyPosition");
const historyPreviousButton = document.querySelector("#historyPrevious");
const historyNextButton = document.querySelector("#historyNext");
const historyEmptyMessage = document.querySelector("#historyEmptyMessage");
const historyGame = document.querySelector("#historyGame");
const historyPlayedAt = document.querySelector("#historyPlayedAt");
const historySolution = document.querySelector("#historySolution");
const historyBoard = document.querySelector("#historyBoard");
const historyAnalysis = document.querySelector("#historyAnalysis");
const historyEfficiencyRow = document.querySelector("#historyEfficiencyRow");
const historyEfficiencyValue = document.querySelector("#historyEfficiencyValue");
const historyLuckRow = document.querySelector("#historyLuckRow");
const historyLuckValue = document.querySelector("#historyLuckValue");
const analysisBlock = document.querySelector("#analysisBlock");
const analysisEfficiencyValue = analysisBlock?.querySelector(
	"[data-analysis=\"efficiency\"]",
);
const analysisLuckValue = analysisBlock?.querySelector("[data-analysis=\"luck\"]");
const resumeSection = document.querySelector("#resume");
const resumeContinueBtn = document.querySelector("#resume-continue");
const backdrop = document.querySelector(".backdrop");
const closeIcons = document.querySelectorAll(".close");
const wholeWordsCheckbox = document.querySelector("#wholeWords");
const remainingWordsCheckbox = document.querySelector("#remainingWords");

/* --------------------------------------------------------------------------------------------------
 * Settings
 ---------------------------------------------------------------------------------------------------*/
const hardModeCheckbox = document.querySelector("#hardMode");

wholeWordsCheckbox.checked = JSON.parse(
	localStorage.getItem("wortsel_wholeWords") || "true",
);

hardModeCheckbox.checked = JSON.parse(
	localStorage.getItem("wortsel_hardMode") || "false",
);

if (remainingWordsCheckbox) {
	remainingWordsCheckbox.checked = JSON.parse(
		localStorage.getItem("wortsel_remainingWords") || "false",
	);
}

/* --------------------------------------------------------------------------------------------------
 * Game state (runtime)
 ---------------------------------------------------------------------------------------------------*/
let activeRow = 0;
let letterIndex = 0;
const firstVisit = JSON.parse(
	localStorage.getItem("wortsel_firstVisit") || "true",
);
let isGameOver = false; // blocks input
let analysisResult = null;
let isReplaying = false;
let modalTimeout = null;
const remainingWordsHintDurationMs = 3000;

let lockedLetters = [null, null, null, null, null]; // fixed, correct letters carried over
// In hard mode, prevent reusing yellow letters at the same position
// Key: position index (0..4), Value: Set of letters banned at that position
let yellowBans = new Map();

const STATE_PREFIX = "wortsel_state::"; // per-word for Challenge saves
const CURRENT_KEY = "wortsel_current"; // exactly one non-challenge game
const STATE_TTL_DAYS = 7; // purge only Challenge saves
const PERSONAL_STATS_KEY = "wortsel_personalStats";
const GAME_HISTORY_KEY = "wortsel_gameHistory";
const GAME_HISTORY_LIMIT = 100;
const storageKey = () => (viaChallenge ? keyFor(solution) : CURRENT_KEY);

let historyEntries = [];
let historyIndex = 0;
let historyEntryId = null;

/* --------------------------------------------------------------------------------------------------
 * Dictionary and solution selection
 ---------------------------------------------------------------------------------------------------*/
const wordList = [...curatedWords, ...additionalWords];
const wordSet = new Set(wordList.map((w) => w.toLowerCase()));
const solutionCandidates = curatedWords.map((word) => word.toLowerCase());
const PATTERN_POW3 = [1, 3, 9, 27, 81];
let remainingSolutions = solutionCandidates.slice();
let solution = curatedWords[getRandomInteger(0, curatedWords.length - 1)]
	.toLowerCase();

/* --------------------------------------------------------------------------------------------------
 * Challenge token from URL (if any)
 ---------------------------------------------------------------------------------------------------*/
const currentUrl = new URL(globalThis.location?.href);
const tokenParam = currentUrl.searchParams.get("t");
let viaChallenge = false;

// These alphabets and mixing constants define the permanent challenge token format.
const TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyzäöüß";
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const MAP32 = Object.fromEntries([...B32].map((c, i) => [c, i]));
const TOKEN_MASK = 0x1ffffff;

function encodeChallengeToken(word) {
	const normalized = word.trim().toLowerCase().normalize("NFC");
	if (normalized.length !== 5) {
		throw new Error("invalid challenge word length");
	}
	let value = 0;
	for (const letter of normalized) {
		const digit = TOKEN_ALPHABET.indexOf(letter);
		if (digit === -1) {
			throw new Error("invalid challenge word character");
		}
		value = value * TOKEN_ALPHABET.length + digit;
	}

	value ^= value >>> 12;
	value = Math.imul(value, 0x45d9f3b) & TOKEN_MASK;
	value ^= value >>> 12;
	value = Math.imul(value, 0x45d9f3b) & TOKEN_MASK;
	value ^= value >>> 12;

	let token = "";
	for (let i = 0; i < 5; i++) {
		token = B32[value & 31] + token;
		value >>>= 5;
	}
	return token;
}

function decodeChallengeToken(token) {
	if (token.length !== 5 || /[^0-9A-HJKMNP-TV-Z]/i.test(token)) {
		throw new Error("invalid challenge token");
	}
	let value = 0;
	for (const c of token.toUpperCase()) {
		value = value * 32 + MAP32[c];
	}

	value = value ^ (value >>> 12) ^ (value >>> 24);
	value = Math.imul(value, 0x19de1f3) & TOKEN_MASK;
	value = value ^ (value >>> 12) ^ (value >>> 24);
	value = Math.imul(value, 0x19de1f3) & TOKEN_MASK;
	value = value ^ (value >>> 12) ^ (value >>> 24);
	if (value >= TOKEN_ALPHABET.length ** 5) {
		throw new Error("challenge token out of range");
	}

	let word = "";
	for (let i = 0; i < 5; i++) {
		word = TOKEN_ALPHABET[value % TOKEN_ALPHABET.length] + word;
		value = Math.floor(value / TOKEN_ALPHABET.length);
	}
	if (!solutionCandidates.includes(word)) {
		throw new Error("unknown challenge word");
	}
	return word;
}

if (tokenParam !== null) {
	try {
		solution = decodeChallengeToken(tokenParam);
		viaChallenge = true;
		currentUrl.searchParams.delete("t");
		history.replaceState(null, "", currentUrl);
		showModal("Herausforderung angenommen!", 1500);
	} catch {
		console.warn(`Invalid challenge token: ${tokenParam}`);
		showModal("Ungültiger Challenge-Link", 2000);
	}
}

/* --------------------------------------------------------------------------------------------------
 * Remote least-played endpoint
 ---------------------------------------------------------------------------------------------------*/
const NEXT_ENDPOINT = "https://wortsel.tehes.deno.net/next-batch";
const NEXT_QUEUE_KEY = "wortsel_nextQueue";

// Controller for current /next-batch request so we can cancel it on reset
let nextFetchController = null;

function storeNextQueue(queue) {
	if (queue.length) {
		sessionStorage.setItem(NEXT_QUEUE_KEY, JSON.stringify(queue));
	} else {
		sessionStorage.removeItem(NEXT_QUEUE_KEY);
	}
}

function takeNextQueuedWord() {
	try {
		const queue = JSON.parse(
			sessionStorage.getItem(NEXT_QUEUE_KEY) || "[]",
		);

		const next = queue[0];
		const rest = queue.slice(1);
		storeNextQueue(rest);

		return next || null;
	} catch {
		return null;
	}
}

/* --------------------------------------------------------------------------------------------------
 * Functions (utilities and game logic)
 ---------------------------------------------------------------------------------------------------*/

function getRandomInteger(min, max) {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Tries to replace the fallback random solution with a least-played word from /next-batch.
 * Uses a session-based queue to minimize backend requests.
 * Non-blocking: safe to call and silently falls back on failures or empty responses.
 */
async function fetchLeastPlayedSolution() {
	if (viaChallenge) return; // keep challenge solution

	const queued = takeNextQueuedWord();
	if (queued) {
		solution = queued.toLowerCase();
		return;
	}

	// Create a controller and expose it globally so resetGame() can abort in-flight requests
	const ac = new AbortController();
	nextFetchController = ac;
	try {
		const res = await fetch(NEXT_ENDPOINT, { signal: ac.signal });
		// Non-OK or no content -> keep fallback
		if (!res.ok || res.status === 204) return;

		const data = await res.json(); // { words: [...] }
		const list = data?.words;
		if (!Array.isArray(list) || list.length === 0) return;

		const nextWord = list[0];
		const rest = list.slice(1);
		storeNextQueue(rest);

		// It's safe to set `solution` here: the word is never exposed before submission
		solution = nextWord.toLowerCase();
	} catch (e) {
		if (e?.name === "AbortError") {
			console.log("[Next] Solution fetch aborted (reset)");
		} else {
			console.log("[Next] Solution fetch failed");
		}
		// ignore; keep fallback
	} finally {
		// Clear only if this call is still the active one
		if (nextFetchController === ac) nextFetchController = null;
	}
}

function setLetterIndex(event) {
	if (isGameOver) return;
	if (event.target.parentElement === rowElements[activeRow]) {
		const letters = Array.from(
			rowElements[activeRow].querySelectorAll(".letter"),
		);
		let index = letters.indexOf(event.target);
		if (index < 0) return;
		// In hard mode, skip locked cells
		if (
			hardModeCheckbox.checked && letters[index].dataset.locked === "true"
		) {
			// find nearest editable cell to the right, then left
			let j = index + 1;
			while (j < letters.length && letters[j].dataset.locked === "true") j++;
			if (j >= letters.length) {
				j = index - 1;
				while (j >= 0 && letters[j].dataset.locked === "true") j--;
			}
			if (j < 0 || j >= letters.length) return;
			index = j;
		}
		letterIndex = index;
		updateActiveLetter();
	}
}

function updateActiveLetter() {
	const letters = Array.from(
		rowElements[activeRow].querySelectorAll(".letter"),
	);
	letters.forEach((letter) => letter.classList.remove("active"));
	if (letterIndex < letters.length) {
		letters[letterIndex].classList.add("active");
	}
}

/**
 * Handles key presses from both physical and on-screen keyboards.
 */
function typeKey(event) {
	if (isGameOver) return;
	const keyEl = event.target?.closest(".key");
	const pressedKey = (keyEl?.textContent || event.key || "").trim().toLowerCase();
	if (!pressedKey) return;

	if (hardModeCheckbox.checked) {
		const domKey = keyEl || [...document.querySelectorAll(".key")]
			.find((k) => k.textContent.trim().toLowerCase() === pressedKey);
		if (domKey?.classList.contains("disabled")) return;
	}

	const letters = [...rowElements[activeRow].querySelectorAll(".letter")];
	const i = letterIndex;

	// caret left (skip locked in hard mode)
	if (pressedKey === "arrowleft") {
		if (letterIndex > 0) {
			let j = letterIndex - 1;
			if (hardModeCheckbox.checked) {
				while (j >= 0 && letters[j].dataset.locked === "true") j--;
			}
			if (j >= 0) {
				letterIndex = j;
				updateActiveLetter();
			}
		}
		return;
	}
	// caret right (skip locked in hard mode)
	if (pressedKey === "arrowright") {
		if (letterIndex < letters.length - 1) {
			let j = letterIndex + 1;
			if (hardModeCheckbox.checked) {
				while (j < letters.length && letters[j].dataset.locked === "true") j++;
			}
			if (j <= letters.length - 1) {
				letterIndex = j;
				updateActiveLetter();
			}
		}
		return;
	}
	// Delete last letter (prefer previous editable cell); support virtual 'back' key
	if (pressedKey === "backspace" || pressedKey === "zurück" || pressedKey === "back") {
		let j = i - 1;
		// skip locked cells in hard mode
		if (hardModeCheckbox.checked) {
			while (j >= 0 && letters[j].dataset.locked === "true") j--;
		}
		if (j >= 0 && letters[j]) {
			// only clear if not locked
			if (
				!(hardModeCheckbox.checked &&
					letters[j].dataset.locked === "true")
			) {
				letters[j].textContent = "";
				letterIndex = j;
				updateActiveLetter();
			}
		}
		return;
	}
	// Delete current/next editable letter
	if (pressedKey === "delete" || pressedKey === "löschen" || pressedKey === "del") {
		let j = i;
		// skip locked cells in hard mode
		if (hardModeCheckbox.checked) {
			while (j < letters.length && letters[j].dataset.locked === "true") j++;
		}
		if (j < letters.length && letters[j]) {
			if (
				!(hardModeCheckbox.checked &&
					letters[j].dataset.locked === "true")
			) {
				letters[j].textContent = "";
				letterIndex = j;
				updateActiveLetter();
			}
		}
		return;
	}
	// Submit current row
	if (pressedKey === "enter" || pressedKey === "eingabe") {
		if (letters.every((l) => l.textContent !== "")) {
			if (!inDatabase(letters) && wholeWordsCheckbox.checked) {
				playErrorAnimation();
				showModal("Kein zulässiges Wort", 1000);
			} else {
				if (nextFetchController) {
					nextFetchController.abort();
					nextFetchController = null;
				}
				colorizeRow(letters);
				colorizeKeyboard(letters);
				updateRemainingSolutions(letters);
				checkEndCondition();
				showRemainingSolutions();
			}
		} else {
			showModal("Zu wenig Zeichen", 1000);
		}
		return;
	}
	// Type a single character
	if (i < letters.length && pressedKey.length === 1) {
		// In hard mode: block locked positions and yellow-banned (pos, char)
		if (hardModeCheckbox.checked) {
			const currentCellLocked = letters[i].dataset.locked === "true";
			if (currentCellLocked) return;
			const bannedAtPos = yellowBans.get(i);
			if (bannedAtPos && bannedAtPos.has(pressedKey)) {
				showModal("Gelb ≠ diese Position", 1000);
				return;
			}
		}
		letters[i].textContent = pressedKey;

		// Advance caret and SKIP locked cells in hard mode
		let next = i + 1;
		if (hardModeCheckbox.checked) {
			while (next < letters.length && letters[next].dataset.locked === "true") next++;
		}
		letterIndex = next; // may equal letters.length → no active cell shown, which is fine
		updateActiveLetter();
	}
}

function handleVirtualKeyFeedback(event) {
	if (isGameOver) return;
	let key = event.key.toLowerCase();
	if (key === "backspace") {
		key = "back";
	} else if (key === "enter") {
		key = "enter";
	}

	const virtualKey = Array.from(document.querySelectorAll(".key"))
		.find((el) => el.textContent.trim().toLowerCase() === key);

	if (virtualKey) {
		if (event.type === "keydown") {
			virtualKey.classList.add("pressed");
		} else if (event.type === "keyup") {
			virtualKey.classList.remove("pressed");
		}
	}
}

function inDatabase(letters) {
	const entered = letters.map((l) => l.textContent).join("").toLowerCase();
	return wordSet.has(entered);
}

function colorizeRow(letters) {
	const tempSolution = solution.split("");

	// Mark correct letters
	letters.forEach((letter, i) => {
		if (letter.textContent === solution[i]) {
			letter.classList.add("correct");
			letter.classList.remove("active");
			tempSolution[i] = "";
		}
	});

	// Mark present letters
	letters.forEach((letter) => {
		if (!letter.classList.contains("correct")) {
			const index = tempSolution.indexOf(letter.textContent);
			if (index !== -1) {
				letter.classList.add("present");
				letter.classList.remove("active");
				tempSolution[index] = "";
			}
		}
	});

	// Mark absent letters
	letters.forEach((letter) => {
		if (
			!letter.classList.contains("correct") &&
			!letter.classList.contains("present")
		) {
			letter.classList.add("absent");
			letter.classList.remove("active");
		}
	});
	// In hard mode, remember yellow bans: the same (pos, letter) is invalid in future guesses
	if (hardModeCheckbox.checked) {
		letters.forEach((letter, i) => {
			if (letter.classList.contains("present")) {
				const ch = (letter.textContent || "").toLowerCase();
				if (!yellowBans.has(i)) yellowBans.set(i, new Set());
				yellowBans.get(i).add(ch);
			}
		});
	}
	// After coloring, capture correct letters for hard mode
	if (hardModeCheckbox.checked) {
		letters.forEach((letter, i) => {
			if (letter.classList.contains("correct")) {
				lockedLetters[i] = letter.textContent;
			}
		});
	}
}

function colorizeKeyboard(letters) {
	const keys = document.querySelectorAll(".key");
	const arrKeys = [...keys].map((key) => key.textContent.trim().toLowerCase());

	letters.forEach((letter) => {
		const j = arrKeys.indexOf(letter.textContent.trim().toLowerCase());
		if (j === -1) return;

		if (
			letter.classList.contains("absent") &&
			!keys[j].classList.contains("correct") &&
			!keys[j].classList.contains("present")
		) {
			keys[j].classList.add("absent");
			// only style as disabled in hard mode
			if (hardModeCheckbox.checked) {
				keys[j].classList.add("disabled");
			}
		}
		if (
			letter.classList.contains("present") &&
			!keys[j].classList.contains("correct")
		) {
			keys[j].classList.add("present");
			keys[j].classList.remove("absent");
		}
		if (letter.classList.contains("correct")) {
			keys[j].classList.add("correct");
			keys[j].classList.remove("present");
			keys[j].classList.remove("absent");
		}
	});
}

function computePatternCode(guess, candidate) {
	const tempCandidate = candidate.split("");
	const result = [0, 0, 0, 0, 0];

	for (let i = 0; i < 5; i++) {
		if (guess[i] === tempCandidate[i]) {
			result[i] = 2;
			tempCandidate[i] = "";
		}
	}

	for (let i = 0; i < 5; i++) {
		if (result[i] !== 0) {
			continue;
		}
		const index = tempCandidate.indexOf(guess[i]);
		if (index !== -1) {
			result[i] = 1;
			tempCandidate[index] = "";
		}
	}

	return result.reduce(
		(code, value, index) => code + value * PATTERN_POW3[index],
		0,
	);
}

function updateRemainingSolutions(letters) {
	if (!remainingWordsCheckbox) {
		return;
	}
	const guess = letters.map((letter) => letter.textContent.toLowerCase()).join("");
	const observedPattern = encodePatternFromRow(rowElements[activeRow]);
	remainingSolutions = remainingSolutions.filter(
		(candidate) => computePatternCode(guess, candidate) === observedPattern,
	);
}

function showRemainingSolutions() {
	if (!remainingWordsCheckbox?.checked || isReplaying || isGameOver) {
		return;
	}
	const count = remainingSolutions.length;
	showModal(`Verbleibende Lösungswörter: ${count}`, remainingWordsHintDurationMs);
}

function applyHardModeStateToRow(rowEl) {
	const cells = [...rowEl.querySelectorAll(".letter")];
	cells.forEach((cell, i) => {
		if (lockedLetters[i]) {
			cell.textContent = lockedLetters[i];
			cell.classList.add("correct");
			cell.dataset.locked = "true"; // prevent editing
		} else {
			cell.dataset.locked = "false";
		}
	});
	// Move cursor to first editable
	const firstEditable = cells.findIndex((c) => c.dataset.locked !== "true");
	letterIndex = firstEditable >= 0 ? firstEditable : 0;
}

function checkEndCondition() {
	const correctLetters = rowElements[activeRow]?.querySelectorAll(".correct") ?? [];
	const winText = [
		"Wahnsinn, eine perfekte Runde!",
		"Wow, das war fantastisch!",
		"Ein beachtlicher Sieg!",
		"Sehr gut gemacht!",
		"Yay, gewonnen!",
		"Puh, das war knapp.",
	];
	let gameEnded = false;
	let analyticsPayload = null;

	if (correctLetters.length === 5) {
		showModal(winText[activeRow], 3000);
		playWinAnimation(correctLetters);
		analyticsPayload = { roundsUntilWin: activeRow + 1 };
		gameEnded = true;
	} else {
		letterIndex = 0;
		activeRow++;
		// Prefill & lock correct letters for the new row in hard mode (only if a next row exists)
		if (activeRow < rowElements.length) {
			if (hardModeCheckbox.checked) {
				applyHardModeStateToRow(rowElements[activeRow]);
			}
			updateActiveLetter();
		}
	}

	if (activeRow === 6) {
		showModal(
			`Leider verloren. Gesucht wurde '${solution.toUpperCase()}'.`,
			3000,
		);
		analyticsPayload = { roundsUntilWin: 0 };
		gameEnded = true;
	}

	if (gameEnded) {
		isGameOver = true;
		removeInputListeners();
		clearGameState();
		const resultKey = (activeRow < 6) ? String(activeRow + 1) : "fail";
		const completedHistoryId = saveCompletedGameToHistory();
		recordPersonalStatsGame(resultKey);

		if (analyticsPayload) {
			// UMAMI ANALYTICS
			globalThis.umami?.track("Wortsel", {
				...analyticsPayload,
				usedDictionary: wholeWordsCheckbox.checked,
				activatedHardMode: hardModeCheckbox.checked,
				activatedRemainingWords: remainingWordsCheckbox?.checked ?? false,
				viaChallenge: viaChallenge,
			});
			//ADOBE ANALYTICS
			globalThis._satellite?.track("ctEvent", {
				ctEvent: {
					name: "Spiele::Wörtchen::Ende",
					position: "Spiele::Wörtchen",
					subPosition: (viaChallenge ? "Shared::" : "") +
						(hardModeCheckbox.checked
							? "Schwer"
							: (wholeWordsCheckbox.checked ? "Standard" : "Leicht")),
					element: "End",
					label: analyticsPayload.roundsUntilWin ? "Completed" : "Game over",
				},
			});
		}

		postCommunityStats({
			solution,
			attempts: (resultKey !== "fail") ? Number(resultKey) : "fail",
		});

		postAnalysis(completedHistoryId);
	}
}

function showModal(text, duration) {
	if (modalTimeout) {
		clearTimeout(modalTimeout);
		modalTimeout = null;
	}
	modalElement.textContent = text;
	modalElement.classList.remove("hidden");

	if (duration > 0) {
		modalTimeout = setTimeout(() => {
			modalElement.classList.add("hidden");
			modalTimeout = null;
		}, duration);
	}
}

function toggleWindow(element) {
	const correctLetters = rowElements[activeRow]?.querySelectorAll(".correct") ?? [];
	if (
		activeRow > 0 &&
		activeRow < 6 &&
		correctLetters.length !== 5 &&
		element.id === "settings" &&
		settingsIcon.dataset.allowDuringGame !== "true"
	) {
		showModal("Nicht während des Spiels möglich", 1000);
	} else {
		element.classList.toggle("hidden");
		backdrop.classList.toggle("hidden");
	}
}

function playWinAnimation(letters) {
	letters.forEach((letter) => letter.classList.add("jump"));
}

function playErrorAnimation() {
	rowElements[activeRow].classList.add("shake");
}

function stopAnyAnimation(event) {
	event.target.classList.remove("jump");
	event.target.classList.remove("shake");
}

function solve() {
	showModal(`Die Lösung lautet '${solution.toUpperCase()}'.`, 2000);
}

function saveSettings() {
	localStorage.setItem("wortsel_wholeWords", JSON.stringify(wholeWordsCheckbox.checked));
	localStorage.setItem("wortsel_hardMode", JSON.stringify(hardModeCheckbox.checked));
	if (remainingWordsCheckbox) {
		localStorage.setItem(
			"wortsel_remainingWords",
			JSON.stringify(remainingWordsCheckbox.checked),
		);
	}
}

/* --------------------------------------------------------------------------------------------------
 * Personal stats
 ---------------------------------------------------------------------------------------------------*/
function createEmptyPersonalStats() {
	return {
		gamesPlayed: 0,
		wins: 0,
		currentStreak: 0,
		maxStreak: 0,
		counts: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0, "6": 0, fail: 0 },
		efficiencyTotal: 0,
		efficiencyCount: 0,
	};
}

function normalizePersonalStats(stats) {
	const emptyStats = createEmptyPersonalStats();
	return {
		...emptyStats,
		...(stats || {}),
		counts: {
			...emptyStats.counts,
			...(stats?.counts || {}),
		},
	};
}

function getPersonalStats() {
	try {
		const storedStats = JSON.parse(localStorage.getItem(PERSONAL_STATS_KEY) || "null");
		return normalizePersonalStats(storedStats);
	} catch (e) {
		console.warn("Personal stats could not be read:", e);
		return normalizePersonalStats();
	}
}

function savePersonalStats(stats) {
	localStorage.setItem(PERSONAL_STATS_KEY, JSON.stringify(stats));
}

function recordPersonalStatsGame(resultKey) {
	if (!personalStatsSection) return;

	const stats = getPersonalStats();
	const didWin = resultKey !== "fail";

	stats.gamesPlayed++;
	stats.counts[resultKey]++;

	if (didWin) {
		stats.wins++;
		stats.currentStreak++;
		stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
	} else {
		stats.currentStreak = 0;
	}

	savePersonalStats(stats);
}

function recordPersonalStatsEfficiency(efficiency) {
	if (!personalStatsSection) return;

	const value = Number(efficiency);
	if (!Number.isFinite(value)) return;

	const stats = getPersonalStats();
	stats.efficiencyTotal += Math.max(0, Math.min(100, Math.round(value)));
	stats.efficiencyCount++;
	savePersonalStats(stats);

	if (!personalStatsSection.classList.contains("hidden")) {
		renderPersonalStats();
	}
}

function setPersonalStatsText(key, text) {
	const element = personalStatsSection?.querySelector(`[data-personal-stat="${key}"]`);
	if (element) {
		element.textContent = text;
	}
}

function renderPersonalStats(stats = getPersonalStats()) {
	if (!personalStatsSection) return;

	stats = normalizePersonalStats(stats);
	const winRate = stats.gamesPlayed ? Math.round((stats.wins / stats.gamesPlayed) * 100) : 0;
	const attemptTotal = [1, 2, 3, 4, 5, 6].reduce(
		(total, attempt) => total + attempt * Number(stats.counts[String(attempt)] || 0),
		0,
	);
	const averageAttempts = stats.wins
		? (attemptTotal / stats.wins).toFixed(2).replace(".", ",")
		: "-";
	const averageEfficiency = stats.efficiencyCount
		? `${Math.round(stats.efficiencyTotal / stats.efficiencyCount)}/100`
		: "-";

	setPersonalStatsText("gamesPlayed", String(stats.gamesPlayed));
	setPersonalStatsText("winRate", `${winRate}%`);
	setPersonalStatsText("averageAttempts", averageAttempts);
	setPersonalStatsText("currentStreak", String(stats.currentStreak));
	setPersonalStatsText("maxStreak", String(stats.maxStreak));
	setPersonalStatsText("averageEfficiency", averageEfficiency);

	const rows = Array.from(personalStatsSection.querySelectorAll(".stats-row"));
	const counts = rows.map((row) => Number(stats.counts[row.dataset.key] || 0));
	const max = Math.max(0, ...counts);

	rows.forEach((row) => {
		const fill = row.querySelector(".stats-fill");
		fill.style.width = "0%";
	});

	void personalStatsSection.offsetWidth;

	rows.forEach((row) => {
		const key = row.dataset.key;
		const count = Number(stats.counts[key] || 0);
		const fill = row.querySelector(".stats-fill");
		const countElement = row.querySelector(".stats-count");
		const pct = stats.gamesPlayed ? Math.round((count / stats.gamesPlayed) * 100) : 0;

		fill.style.width = max && count ? (count / max) * 100 + "%" : "0%";
		countElement.textContent = `${pct}%`;
	});

	personalStatsSection.classList.remove("hidden");
	backdrop.classList.remove("hidden");
}

function openPersonalStats() {
	renderPersonalStats();
}

function resetGame() {
	isGameOver = false;
	historyEntryId = null;
	removeInputListeners();
	clearGameState();
	const letters = document.querySelectorAll("main .letter");
	const keys = document.querySelectorAll(".key");

	howToSection.classList.add("hidden");
	settingsSection.classList.add("hidden");
	statsSection.classList.add("hidden");
	personalStatsSection?.classList.add("hidden");
	backdrop.classList.add("hidden");
	resumeSection.classList.add("hidden");

	letters.forEach((letter) => {
		letter.textContent = "";
		letter.classList.remove("correct", "present", "absent", "active");
		letter.dataset.locked = "false";
	});
	keys.forEach((key) => {
		key.classList.remove("correct", "present", "absent", "disabled");
	});

	lockedLetters = [null, null, null, null, null];
	yellowBans = new Map();
	remainingSolutions = solutionCandidates.slice();

	statsSection.classList.add("hidden");
	personalStatsSection?.classList.add("hidden");
	backdrop.classList.add("hidden");

	resetAnalysisBlock();

	solution = curatedWords[getRandomInteger(0, curatedWords.length - 1)]
		.toLowerCase();
	viaChallenge = false;
	activeRow = 0;
	letterIndex = 0;
	updateActiveLetter();
	addInputListeners();
	if (nextFetchController) {
		nextFetchController.abort();
		nextFetchController = null;
	}
	fetchLeastPlayedSolution();
	showModal("Neue Runde, neues Glück", 1000);
}

// Manage keyboard input listeners (to disable input after game end)
let inputController;
function addInputListeners() {
	// prevent duplicate listeners
	if (inputController) return;
	inputController = new AbortController();
	const { signal } = inputController;
	document.addEventListener("keyup", typeKey, { signal });
	document.addEventListener("keydown", handleVirtualKeyFeedback, { signal });
	document.addEventListener("keyup", handleVirtualKeyFeedback, { signal });
	keyboardElement.addEventListener("click", typeKey, { signal });
	gameBoardEl.addEventListener("click", setLetterIndex, { signal });
}
function removeInputListeners() {
	// remove listeners
	inputController?.abort();
	inputController = null;
}

function getTextTemplate(element, replacements = {}) {
	const template = element.dataset.text;
	return Object.entries(replacements).reduce(
		(text, [placeholder, value]) => text.replace(`{{${placeholder}}}`, value),
		template,
	);
}

/* --------------------------------------------------------------------------------------------------
 * Community stats (UI + POST)
 ---------------------------------------------------------------------------------------------------*/

// Normalizes a word for consistent server communication.
function normalizeWord(s) {
	return (s ?? "").toString().trim().toUpperCase().normalize("NFC");
}

// Posts the result to the community stats endpoint and renders the returned stats.
async function postCommunityStats({ solution, attempts }) {
	try {
		const SOL = normalizeWord(solution);
		const endpoint = "https://wortsel.tehes.deno.net/stats";

		const res = await fetch(endpoint, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				solution: SOL,
				attempts: (attempts >= 1 && attempts <= 6) ? attempts : "fail",
			}),
			mode: "cors",
			keepalive: true,
		});

		if (!res.ok) {
			console.warn("Community stats request failed:", res.status);
			return;
		}

		const response = await res.json(); // { ok: true, stats: {...} }

		if (response.stats && typeof renderCommunityStats === "function") {
			renderCommunityStats(response.stats, {
				myResult: (attempts >= 1 && attempts <= 6) ? String(attempts) : "fail",
			});
		} else {
			console.log("Community stats:", response.stats);
		}
	} catch (e) {
		console.warn("community stats failed", e);
	}
}

// Renders the community stats in the stats section.
function renderCommunityStats(dist, { myResult, analysis } = {}) {
	const meta = statsSection.querySelector(".stats-meta");
	const list = statsSection.querySelector(".stats-list");

	const [textBeforeSolution, textAfterSolution] = getTextTemplate(meta, {
		TOTAL: dist.total,
	}).split("{{SOLUTION}}");
	const solutionElement = document.createElement("strong");
	solutionElement.textContent = `"${solution.toUpperCase()}"`;
	meta.replaceChildren(textBeforeSolution, solutionElement, textAfterSolution);

	const rows = Array.from(list.querySelectorAll(".stats-row"));
	const counts = rows.map((r) => Number(dist.counts?.[r.dataset.key] || 0));
	const max = Math.max(0, ...counts);

	rows.forEach((r) => r.classList.remove("mine"));

	rows.forEach((row) => {
		const fill = row.querySelector(".stats-fill");
		fill.style.width = "0%";
	});

	statsSection.classList.remove("hidden");
	backdrop.classList.remove("hidden");

	void statsSection.offsetWidth;

	rows.forEach((row) => {
		const key = row.dataset.key;
		const count = Number(dist.counts?.[key] || 0);
		const fill = row.querySelector(".stats-fill");
		fill.style.width = max && count ? (count / max) * 100 + "%" : "0%";

		const pct = dist.total ? Math.round((count / dist.total) * 100) : 0;
		const cntEl = row.querySelector(".stats-count");
		cntEl.textContent = `${pct}%`;

		const isMine = String(myResult) === key;
		row.classList.toggle("mine", isMine);
	});

	if (analysis) {
		renderAnalysis(analysis, { recordPersonalStats: false });
	}
}

/* --------------------------------------------------------------------------------------------------
 * Post-game analysis (E/L)
 ---------------------------------------------------------------------------------------------------*/
const ANALYZE_ENDPOINT = "https://wortsel.tehes.deno.net/analyze";

function encodePatternFromRow(rowEl) {
	const cells = rowEl.querySelectorAll(".letter");
	let code = 0;

	for (let i = 0; i < cells.length; i++) {
		const cell = cells[i];
		let value = 0;
		if (cell.classList.contains("correct")) {
			value = 2;
		} else if (cell.classList.contains("present")) {
			value = 1;
		}
		code += value * PATTERN_POW3[i];
	}

	return code;
}

function collectCompletedGuessesWithPatterns() {
	const guesses = [];
	const patterns = [];

	for (const row of rowElements) {
		const cells = Array.from(row.querySelectorAll(".letter"));
		if (!cells.every((cell) => cell.textContent !== "")) continue;
		const word = cells.map((cell) => cell.textContent).join("");
		guesses.push(word);
		patterns.push(encodePatternFromRow(row));
	}

	return { guesses, patterns };
}

function resetAnalysisBlock() {
	analysisResult = null;
	if (!analysisBlock) return;
	analysisBlock.classList.add("hidden");
	if (analysisEfficiencyValue) analysisEfficiencyValue.textContent = "";
	if (analysisLuckValue) analysisLuckValue.textContent = "";
}

function renderAnalysis(data, { recordPersonalStats = true } = {}) {
	if (!analysisBlock || !analysisEfficiencyValue || !analysisLuckValue) return;
	const eff = Number(data?.E);
	const luck = Number(data?.L);
	if (!Number.isFinite(eff) || !Number.isFinite(luck)) return;

	const E = Math.max(0, Math.min(100, Math.round(eff)));
	const L = Math.max(0, Math.min(100, Math.round(luck)));

	analysisResult = { E, L };
	analysisEfficiencyValue.textContent = `${String(E)}/100`;
	analysisLuckValue.textContent = `${String(L)}/100`;
	analysisBlock.classList.remove("hidden");
	if (recordPersonalStats) {
		recordPersonalStatsEfficiency(E);
	}
}

async function postAnalysis(historyId) {
	resetAnalysisBlock();
	if (!analysisBlock || !wholeWordsCheckbox.checked) return;

	const { guesses, patterns } = collectCompletedGuessesWithPatterns();
	if (!guesses.length) return;

	const normalizedGuesses = guesses.map((guess) => normalizeWord(guess));

	try {
		const res = await fetch(ANALYZE_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				guesses: normalizedGuesses,
				patterns,
				hardMode: hardModeCheckbox.checked === true,
			}),
			mode: "cors",
		});

		if (!res.ok) {
			console.warn("Analysis request failed:", res.status);
			return;
		}

		const data = await res.json();
		console.log("Analyze response:", data);
		updateHistoryAnalysis(historyId, data);
		if (historyEntryId === historyId) {
			renderAnalysis(data);
		} else {
			const efficiency = normalizeHistoryScore(data?.E);
			if (efficiency !== null) {
				recordPersonalStatsEfficiency(efficiency);
			}
		}
	} catch (e) {
		console.warn("analysis request failed", e);
	}
}

function formatHistoryDate(playedAt) {
	return new Date(playedAt).toLocaleDateString("de-DE", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	});
}

function decodePatternCode(code) {
	return PATTERN_POW3.map((power) => Math.floor(code / power) % 3);
}

function clearHistoryBoard() {
	if (!historyBoard) return;

	historyBoard.querySelectorAll(".letter").forEach((cell) => {
		cell.textContent = "";
		cell.classList.remove("active", "correct", "present", "absent", "jump", "shake");
		delete cell.dataset.locked;
	});
}

function renderHistoryGame() {
	if (!historySection || !historyBoard) return;

	const entry = historyEntries[historyIndex];
	const hasEntry = Boolean(entry);
	historyPosition.textContent = hasEntry
		? `Spiel ${historyIndex + 1} von ${historyEntries.length}`
		: "Keine Spiele";
	historyPreviousButton.disabled = !hasEntry || historyIndex >= historyEntries.length - 1;
	historyNextButton.disabled = !hasEntry || historyIndex <= 0;
	historyEmptyMessage.classList.toggle("hidden", hasEntry);
	historyGame.classList.toggle("hidden", !hasEntry);
	clearHistoryBoard();

	if (!hasEntry) return;

	historyPlayedAt.textContent = formatHistoryDate(entry.playedAt);
	historySolution.textContent = `Lösung: ${entry.solution}`;

	const rows = Array.from(historyBoard.querySelectorAll(".row"));
	rows.forEach((row, rowIndex) => {
		const guess = entry.guesses[rowIndex];
		if (!guess) return;

		const patternValues = decodePatternCode(entry.patterns[rowIndex]);
		const cells = Array.from(row.querySelectorAll(".letter"));
		Array.from(guess).forEach((letter, cellIndex) => {
			const cell = cells[cellIndex];
			cell.textContent = letter;
			cell.classList.add(["absent", "present", "correct"][patternValues[cellIndex]]);
		});
	});

	const hasEfficiency = entry.efficiency !== null;
	const hasLuck = entry.luck !== null;
	historyEfficiencyRow.classList.toggle("hidden", !hasEfficiency);
	historyLuckRow.classList.toggle("hidden", !hasLuck);
	historyEfficiencyValue.textContent = hasEfficiency ? `${entry.efficiency}/100` : "";
	historyLuckValue.textContent = hasLuck ? `${entry.luck}/100` : "";
	historyAnalysis.classList.toggle("hidden", !hasEfficiency && !hasLuck);
}

function openHistory() {
	if (!historySection) return;

	historyEntries = readGameHistory();
	historyIndex = 0;
	renderHistoryGame();
	historySection.classList.remove("hidden");
	backdrop.classList.remove("hidden");
}

function changeHistoryGame(direction) {
	if (!historyEntries.length) return;

	historyIndex = Math.max(
		0,
		Math.min(historyEntries.length - 1, historyIndex + direction),
	);
	renderHistoryGame();
}

/* --------------------------------------------------------------------------------------------------
 * Sharing (challenge)
 ---------------------------------------------------------------------------------------------------*/

// Builds an emoji grid representing the played rows.
function buildEmojiGrid() {
	// Collect rows that were actually played (0..activeRow-1 if win earlier)
	const rows = Array.from(document.querySelectorAll("main .row")).slice(
		0,
		Math.min(activeRow + 1, 6),
	);
	const mapCell = (el) => {
		if (el.classList.contains("correct")) return "🟩";
		if (el.classList.contains("present")) return "🟨";
		return "⬜";
	};
	return rows
		// only include rows that have 5 filled letters
		.filter((r) => Array.from(r.querySelectorAll(".letter")).every((c) => c.textContent !== ""))
		.map((r) => Array.from(r.querySelectorAll(".letter")).map(mapCell).join(""))
		.join("\n");
}

// Shares the challenge URL and emoji grid via Web Share API or clipboard.
function shareChallenge() {
	const token = encodeChallengeToken(solution);

	const url = new URL(location.href);
	url.searchParams.set("t", token);
	const shareUrl = url.toString();

	const grid = buildEmojiGrid();
	const msgtext = getTextTemplate(shareBtn, {});
	const lines = [msgtext];

	if (analysisResult) {
		lines.push(`🎯: ${analysisResult.E}/100 🍀: ${analysisResult.L}/100`);
	}

	if (grid) lines.push(grid);
	lines.push(`Jetzt Herausforderung annehmen: ${shareUrl}`);

	const msg = lines.join("\n");

	if (navigator.clipboard?.writeText) {
		navigator.clipboard.writeText(msg).then(() => {
			showModal("Challenge-Text kopiert", 1000);
		});
	}

	if (navigator.share) {
		navigator.share({ text: msg })
			.catch((error) => {
				if (error.name !== "AbortError") {
					return navigator.share({ url: shareUrl });
				}
			});
	}
}

/* --------------------------------------------------------------------------------------------------
 * Persist: Game State (word-centric) + TTL purge (Challenge only)
 ---------------------------------------------------------------------------------------------------*/
const keyFor = (word) => STATE_PREFIX + normalizeWord(word);

function collectGuesses() {
	const guesses = [];

	for (let i = 0; i < activeRow; i++) {
		const letters = [...rowElements[i].querySelectorAll(".letter")]
			.map((cell) => cell.textContent.toLowerCase());
		guesses.push(letters.join(""));
	}

	return guesses;
}

function saveGameState() {
	if (activeRow === 0 || isGameOver) return; // only unfinished games
	const payload = { guesses: collectGuesses(), ts: Date.now() };
	if (viaChallenge) {
		localStorage.setItem(keyFor(solution), JSON.stringify(payload));
	} else {
		localStorage.setItem(
			CURRENT_KEY,
			JSON.stringify({
				solution: normalizeWord(solution),
				...payload,
			}),
		);
	}
}

function clearGameState() {
	if (viaChallenge) {
		localStorage.removeItem(keyFor(solution));
	} else {
		localStorage.removeItem(CURRENT_KEY);
	}
}

/* --------------------------------------------------------------------------------------------------
 * Game history
 ---------------------------------------------------------------------------------------------------*/
function createHistoryId() {
	return globalThis.crypto?.randomUUID?.() ||
		`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function normalizeHistoryScore(value) {
	if (value === null || value === undefined) return null;

	const numericValue = Number(value);
	if (!Number.isFinite(numericValue)) return null;

	return Math.max(0, Math.min(100, Math.round(numericValue)));
}

function normalizeHistoryEntry(entry, usedIds) {
	if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;

	const solutionValue = normalizeWord(entry.solution);
	const guesses = Array.isArray(entry.guesses)
		? entry.guesses.map((guess) => normalizeWord(guess))
		: [];
	const patterns = Array.isArray(entry.patterns)
		? entry.patterns.map((pattern) => Number(pattern))
		: [];
	const playedAt = new Date(entry.playedAt);

	if (
		Array.from(solutionValue).length !== 5 ||
		guesses.length < 1 ||
		guesses.length > 6 ||
		guesses.some((guess) => Array.from(guess).length !== 5) ||
		patterns.length !== guesses.length ||
		patterns.some((pattern) => !Number.isInteger(pattern) || pattern < 0 || pattern > 242) ||
		!Number.isFinite(playedAt.getTime())
	) {
		return null;
	}

	let id = typeof entry.id === "string" && entry.id.trim()
		? entry.id
		: createHistoryId();
	while (usedIds.has(id)) {
		id = createHistoryId();
	}
	usedIds.add(id);

	return {
		id,
		playedAt: playedAt.toISOString(),
		solution: solutionValue,
		guesses,
		patterns,
		efficiency: normalizeHistoryScore(entry.efficiency),
		luck: normalizeHistoryScore(entry.luck),
	};
}

function readGameHistory() {
	try {
		const parsed = JSON.parse(localStorage.getItem(GAME_HISTORY_KEY) || "[]");
		if (!Array.isArray(parsed)) return [];

		const usedIds = new Set();
		return parsed
			.map((entry) => normalizeHistoryEntry(entry, usedIds))
			.filter((entry) => entry !== null)
			.slice(0, GAME_HISTORY_LIMIT);
	} catch (error) {
		console.warn("Game history could not be read:", error);
		return [];
	}
}

function saveGameHistory(entries) {
	try {
		localStorage.setItem(
			GAME_HISTORY_KEY,
			JSON.stringify(entries.slice(0, GAME_HISTORY_LIMIT)),
		);
		return true;
	} catch (error) {
		console.warn("Game history could not be saved:", error);
		return false;
	}
}

function addHistoryGame(entry) {
	const entries = readGameHistory();
	if (entries.some((existingEntry) => existingEntry.id === entry.id)) {
		return entry.id;
	}

	saveGameHistory([entry, ...entries]);
	return entry.id;
}

function saveCompletedGameToHistory() {
	if (historyEntryId) return historyEntryId;

	const { guesses, patterns } = collectCompletedGuessesWithPatterns();
	if (!guesses.length) return null;

	const entry = {
		id: createHistoryId(),
		playedAt: new Date().toISOString(),
		solution: normalizeWord(solution),
		guesses: guesses.map((guess) => normalizeWord(guess)),
		patterns,
		efficiency: null,
		luck: null,
	};

	historyEntryId = addHistoryGame(entry);
	return historyEntryId;
}

function updateHistoryAnalysis(id, data) {
	if (!id) return;

	const efficiency = normalizeHistoryScore(data?.E);
	const luck = normalizeHistoryScore(data?.L);
	if (efficiency === null && luck === null) return;

	const entries = readGameHistory();
	const entry = entries.find((historyEntry) => historyEntry.id === id);
	if (!entry) return;

	if (efficiency !== null) entry.efficiency = efficiency;
	if (luck !== null) entry.luck = luck;
	saveGameHistory(entries);

	if (historySection && !historySection.classList.contains("hidden")) {
		historyEntries = entries;
		renderHistoryGame();
	}
}

function purgeExpiredChallengeStates(maxAgeDays = STATE_TTL_DAYS) {
	const cutoffTimestamp = Date.now() - maxAgeDays * 86400e3; // days → ms

	for (let i = localStorage.length - 1; i >= 0; i--) {
		const key = localStorage.key(i);
		if (!key || !key.startsWith(STATE_PREFIX)) continue; // only challenge saves
		try {
			const state = JSON.parse(localStorage.getItem(key) || "null");
			const isExpired = !state || !state.ts || state.ts < cutoffTimestamp;
			if (isExpired) {
				localStorage.removeItem(key);
			}
		} catch {
			// If parsing fails, remove the bad entry to keep storage clean
			localStorage.removeItem(key);
		}
	}
}

function replayByTyping(guesses = []) {
	if (!Array.isArray(guesses) || guesses.length === 0) return;

	isReplaying = true;
	try {
		guesses.forEach((word) => {
			word.split("").forEach((ch) => typeKey({ key: ch }));
			typeKey({ key: "enter" });
		});
	} finally {
		isReplaying = false;
	}
}

function continueResume() {
	const raw = localStorage.getItem(storageKey());
	const data = JSON.parse(raw);
	if (!viaChallenge && data.solution) {
		solution = data.solution.toLowerCase();
	}
	replayByTyping(data.guesses);
	toggleWindow(resumeSection);
}

/* --------------------------------------------------------------------------------------------------
 * Initialization
 ---------------------------------------------------------------------------------------------------*/
function initGame() {
	purgeExpiredChallengeStates();

	if (firstVisit === true) {
		howToSection.classList.remove("hidden");
		backdrop.classList.remove("hidden");
		localStorage.setItem("wortsel_firstVisit", JSON.stringify(false));
	}

	document.addEventListener("touchstart", () => {}, false);
	addInputListeners();

	gameBoardEl.addEventListener("animationend", stopAnyAnimation, false);
	headlineElement?.addEventListener("click", resetGame, false);
	restartButtons.forEach((btn) => btn.addEventListener("click", resetGame, false));
	shareBtn?.addEventListener("click", shareChallenge, false);
	resumeContinueBtn?.addEventListener("click", continueResume, false);

	howToIcon.addEventListener("click", () => toggleWindow(howToSection), false);
	settingsIcon.addEventListener("click", () => toggleWindow(settingsSection), false);
	statsIcon?.addEventListener("click", openPersonalStats, false);
	historyIcon?.addEventListener("click", openHistory, false);
	historyPreviousButton?.addEventListener("click", () => changeHistoryGame(1), false);
	historyNextButton?.addEventListener("click", () => changeHistoryGame(-1), false);
	closeIcons.forEach((icon) => {
		icon.addEventListener("click", () => {
			toggleWindow(icon.parentElement);
		}, false);
	});

	backdrop.addEventListener("click", () => {
		[howToSection, settingsSection, statsSection, personalStatsSection, historySection, resumeSection].forEach((section) => {
			if (section && !section.classList.contains("hidden")) {
				toggleWindow(section);
			}
		});
	}, false);

	wholeWordsCheckbox.addEventListener("change", saveSettings, false);
	hardModeCheckbox.addEventListener("change", saveSettings, false);
	remainingWordsCheckbox?.addEventListener("change", saveSettings, false);

	// Save settings + game state on leave/tab switch
	globalThis.addEventListener("pagehide", () => {
		saveSettings();
		saveGameState();
	}, { capture: true });
	globalThis.addEventListener("beforeunload", () => {
		saveSettings();
		saveGameState();
	}, { capture: true });
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") {
			saveSettings();
			saveGameState();
		}
	}, { capture: true });

	// Keep UI in sync across tabs/windows
	globalThis.addEventListener("storage", (e) => {
		if (e.key === "wortsel_wholeWords" && wholeWordsCheckbox) {
			wholeWordsCheckbox.checked = JSON.parse(e.newValue || "true");
		}
		if (e.key === "wortsel_hardMode" && hardModeCheckbox) {
			hardModeCheckbox.checked = JSON.parse(e.newValue || "false");
		}
		if (e.key === "wortsel_remainingWords" && remainingWordsCheckbox) {
			remainingWordsCheckbox.checked = JSON.parse(e.newValue || "false");
		}
	});

	// Resume logic:
	// If we have a saved game, show resume modal. Otherwise, fetch least-played solution.
	(async () => {
		if (localStorage.getItem(storageKey())) {
			toggleWindow(resumeSection);
		} else {
			await fetchLeastPlayedSolution();
		}
	})();

	console.log(`curated words: ${curatedWords.length}`);
	console.log(`additional words: ${additionalWords.length}`);
	console.log(`altogether: ${wordList.length}`);
}

/* --------------------------------------------------------------------------------------------------
 * Public members (exposed in window scope)
 ---------------------------------------------------------------------------------------------------*/
globalThis.wortsel = {
	initGame,
	solve,
	renderCommunityStats,
	renderPersonalStats,
	/* Test with:
	wortsel.renderCommunityStats(
	  { total: 100, counts: { "1":5,"2":10,"3":20,"4":25,"5":20,"6":10,"fail":10 } },
	  { myResult: "3", analysis: { E: 84, L: 61 } });
	wortsel.renderPersonalStats({
	  gamesPlayed: 42,
	  wins: 36,
	  currentStreak: 5,
	  maxStreak: 11,
	  counts: { "1":2,"2":6,"3":12,"4":9,"5":5,"6":2,"fail":6 },
	  efficiencyTotal: 2890,
	  efficiencyCount: 36
	});
	*/
};

globalThis.wortsel.initGame();

/* --------------------------------------------------------------------------------------------------
 * Service Worker configuration
 * - USE_SERVICE_WORKER: enable or disable SW for this project
 * - SERVICE_WORKER_VERSION: bump to force new SW and new cache
 * - AUTO_RELOAD_ON_SW_UPDATE: reload page once after an update
 -------------------------------------------------------------------------------------------------- */
const USE_SERVICE_WORKER = true;
const SERVICE_WORKER_VERSION = "2026-12-11-v2";
const AUTO_RELOAD_ON_SW_UPDATE = false;

/* --------------------------------------------------------------------------------------------------
 * Project detection
 * - GitHub Pages: user.github.io/projektname/... -> slug = "projektname", scope = /projektname/
 * - Everything else (localhost, custom domain): whole origin is one project
 -------------------------------------------------------------------------------------------------- */
function getProjectInfo() {
	const url = new URL(globalThis.location.href);
	const pathParts = url.pathname.split("/").filter(Boolean);
	const hostname = url.hostname;

	const isGitHubPages = hostname.endsWith("github.io");

	let projectScope;
	let projectSlug;

	if (isGitHubPages && pathParts.length > 0) {
		// Example: https://user.github.io/project/
		const first = pathParts[0].toLowerCase();
		projectScope = `${url.origin}/${first}/`;
		projectSlug = first;
	} else {
		// Example: http://127.0.0.1:5500/ or https://nba-spielplan.de/
		projectScope = `${url.origin}/`;
		projectSlug = hostname.replace(/[^\w-]/g, "_").toLowerCase();
	}

	const isGitHubUserRoot = isGitHubPages && pathParts.length === 0;

	return { projectScope, projectSlug, isGitHubUserRoot };
}

const {
	projectScope: PROJECT_SCOPE,
	projectSlug: PROJECT_SLUG,
	isGitHubUserRoot,
} = getProjectInfo();

const SW_CACHE_PREFIX = `${PROJECT_SLUG}-cache-`; // SW caches: "<slug>-cache-<version>"

async function shouldSkipServiceWorker(swUrl) {
	try {
		const response = await fetch(swUrl, {
			method: "HEAD",
			cache: "no-store",
		});

		if (response.redirected) {
			console.log(
				`Service Worker skipped: ${swUrl} redirects to ${response.url}. Use the canonical host for PWA features.`,
			);
			return true;
		}

		if (!response.ok) {
			console.log(
				`Service Worker skipped: ${swUrl} returned status ${response.status}.`,
			);
			return true;
		}
	} catch (error) {
		console.log("Service Worker preflight check failed, trying to register anyway:", error);
	}

	return false;
}

/* Service Worker registration and cleanup */
async function registerServiceWorker() {
	try {
		const swUrl = `./service-worker.js?v=${SERVICE_WORKER_VERSION}`;

		if (await shouldSkipServiceWorker(swUrl)) {
			return;
		}

		const registration = await navigator.serviceWorker.register(
			swUrl,
			{ scope: "./", updateViaCache: "none" },
		);

		// check for updates immediately
		registration.update().catch((error) => {
			console.log("Service Worker update check failed:", error);
		});

		console.log(
			`Service Worker registered for project "${PROJECT_SLUG}" with scope:`,
			registration.scope,
		);
	} catch (error) {
		console.log("Service Worker registration failed:", error);
	}
}

async function unregisterServiceWorkers() {
	const registrations = await navigator.serviceWorker.getRegistrations();
	let changedSomething = false;

	if (registrations.length) {
		// Only unregister SWs whose scope belongs to this project
		const projectRegistrations = registrations.filter(
			(r) => r.scope === PROJECT_SCOPE || r.scope.startsWith(PROJECT_SCOPE),
		);

		if (projectRegistrations.length) {
			await Promise.all(projectRegistrations.map((r) => r.unregister()));
			changedSomething = true;
		}
	}

	if ("caches" in globalThis) {
		const keys = await caches.keys();

		// Remove only Service Worker caches for this project:
		// - SW caches start with "<slug>-cache-"
		// - Data / app caches can use "<slug>-data-cache" and are not touched here
		const swCaches = keys.filter(
			(k) => k.startsWith(SW_CACHE_PREFIX) && !k.includes("-data-cache"),
		);

		if (swCaches.length) {
			await Promise.all(swCaches.map((k) => caches.delete(k)));
			changedSomething = true;
		}
	}

	if (changedSomething) {
		console.log(
			`Service workers and SW caches for project "${PROJECT_SLUG}" cleared. Reloading page...`,
		);
		globalThis.location.reload();
	} else {
		console.log(
			`No service worker or SW caches found for project "${PROJECT_SLUG}". Not reloading again.`,
		);
	}
}

/* Auto reload on SW controller change and init */
if ("serviceWorker" in navigator) {
	const hadControllerAtStart = !!navigator.serviceWorker.controller;
	let hasHandledControllerChange = false;

	navigator.serviceWorker.addEventListener("controllerchange", () => {
		if (!hadControllerAtStart) return;
		if (hasHandledControllerChange) return;
		hasHandledControllerChange = true;

		if (AUTO_RELOAD_ON_SW_UPDATE) {
			globalThis.location.reload();
		} else {
			console.log("Service Worker updated; auto reload disabled.");
		}
	});

	globalThis.addEventListener("DOMContentLoaded", async () => {
		// hard safety: never use a service worker on GitHub user root pages
		if (isGitHubUserRoot) {
			console.log(
				"Service Worker disabled on GitHub user root page to avoid affecting project sites.",
			);
			return;
		}

		if (USE_SERVICE_WORKER) {
			await registerServiceWorker();
		} else {
			await unregisterServiceWorkers();
		}
	});
}
