# Wortsel - A Word Game

Wortsel is a browser-based word game inspired by Wordle, allowing players to guess a hidden word
within six attempts. The game is designed as a Progressive Web App (PWA) and can be played on both
mobile devices and desktop browsers.

🔗 **Play Here:** [Wortsel](https://tehes.github.io/wortsel/)

## 📜 Disclaimer

Wortsel is an independent, non-commercial project created for fun and personal use. It is inspired
by Wordle but has no direct affiliation with Wordle or its developers. All rights to Wordle belong
to their respective owners. Wortsel is a unique interpretation of the game with additional features
and is not an official Wordle product. The project does not provide downloadable software and is not
intended for redistribution. It has also been used as the basis for white-label deployments (e.g.
FAZ). All brand assets in such deployments belong to their respective owners.

## What Makes Wortsel Unique?

- **Optional Word List**: Players can enable or disable dictionary verification for either a
  structured challenge or more flexible input.
- **Unlimited Rounds**: No daily limit – play as many puzzles as you like.
- **Support for German Characters**: Ä, Ö, and Ü are playable, making it perfect for German words.
- **Free Cursor Movement**: Instead of typing strictly from left to right, the cursor can be placed
  anywhere in the word.
- **Keyboard Animations & Arrow Keys**: Visual feedback and the ability to move the cursor using
  arrow keys.
- **Offline Play**: Thanks to an integrated service worker, the game can be played without an
  internet connection.
- **Responsive Design**: Optimized for both desktop and mobile devices.
- **Settings Persistence**: Last game options are stored in `localStorage`.
- **Saved Game Resume**: Unfinished puzzles are automatically saved and can be resumed when the page
  is reloaded.
- **Personal Statistics**: Local stats cover played games, win rate, streaks, average attempts,
  average efficiency, and attempt distribution.
- **Local Game History (public version)**: Keeps the latest 100 completed regular and challenge
  games in the browser and renders one read-only historical board at a time.
- **Shareable Puzzles**:
  - Append `?t=<token>` to the URL to set a specific solution, useful for custom challenges.
  - Tokens encode the solution word and are validated on load; invalid tokens are ignored.
  - After loading, the parameter is removed so that refreshes start a random puzzle again.
  - In the stats dialog there is a **Share Button**, which generates such a link (with token) and
    opens the device’s Share Sheet (or copies the link).
- **Hard Mode (strict)**: Once enabled, green letters are locked in place, gray keys cannot be used
  again, and yellow letters may not be placed again at the same position. This stricter variant
  reduces trial‑and‑error and forces more deduction, going beyond Wordle’s hard mode.
  - **Community stats** — after each game, a dialog shows the global attempt distribution (1–6 and
    **X**). Your own result row is highlighted.
  - **Least‑played solution** — by default, the game fetches the least‑played word from the server
    to ensure variety across the community. If unavailable, a random fallback is used.
- **Post-game analysis (Efficiency & Luck)**: After each game, the stats dialog can show two scores
  (0-100) computed from your guesses/patterns via the analysis endpoint.

## How to Play

1. Enter a five-letter word.
2. Press **Enter** to check the word.
3. Colors indicate how close you are:
   - **Green**: Letter is correct and in the right position.
   - **Yellow**: Letter is in the word but in the wrong position.
   - **Gray**: Letter is not in the word.
4. Solve the word within six attempts.

### Settings

- **Whole words only** (`wholeWords`): If enabled, guesses must be valid dictionary words; invalid
  guesses are rejected.
- **Hard Mode (strict)** (`hardMode`): Locks green letters, disables gray keys, and forbids
  repeating a yellow letter at the same position in later guesses.
- **Remaining solution words** (`remainingWords`, public version only): Briefly shows how many words
  from the curated solution list still match the feedback after each non-final guess.

## Community Statistics (Privacy‑friendly)

- After game end, Wortsel sends the outcome (attempt **1–6** or **fail**) and fetches the aggregated
  distribution for the specific solution.
- The server replies **atomically with the updated stats**.
- The modal shows seven rows (1–6 and **X**), scaled by the largest bucket; your row is highlighted.
- **No personal data** is transmitted; only the normalized solution key and bucket counts are
  stored.

> **Offline:** When offline, the game works normally but stats cannot be updated or displayed.
> (Optional backlog/flush can be added in future.)

## Personal Statistics (Local)

- Personal play stats are stored locally in the browser under the `localStorage` key
  `wortsel_personalStats`.
- The personal stats dialog shows played words, win rate, average attempts, average efficiency,
  current streak, longest streak, and the local attempt distribution.
- Average efficiency only includes games where the analysis endpoint returned an efficiency score.
- These stats are not sent to the server, not synced across browsers, and are cleared when the user
  deletes browser/site data.

## Game History (Local, Public Version)

- Completed regular and challenge games are stored newest-first under the `localStorage` key
  `wortsel_gameHistory`.
- The history keeps at most 100 games. Each entry contains a unique ID, completion timestamp,
  solution, guesses, pattern codes, and optional efficiency and luck scores.
- Efficiency and luck are initially stored as unavailable and added to the matching entry when the
  asynchronous analysis response arrives.
- The history dialog renders exactly one read-only six-row board. Arrow buttons navigate to older
  or newer games without affecting the current game or keyboard.
- Invalid or corrupted history data is ignored safely. History is not synced between browsers and
  is cleared when the user deletes browser/site data.
- This feature is available in `index.html` and is intentionally not included in the FAZ
  white-label version.

## Install as a PWA

- For Chrome, Edge, or Firefox: Select "Add to Home Screen."
- For iOS: Open the page in Safari and use the "Share" menu to add it to the home screen.

### Favicon and app icons

Wortsel uses the same green tile W in two layouts. The favicon fills the browser tab icon area.
The app icon leaves a white margin so system masks can crop the edges safely.

| File | Use | Manifest purpose |
| --- | --- | --- |
| [favicon.svg](icons/favicon.svg) | Browser tabs and bookmarks | — |
| [app-icon.svg](icons/app-icon.svg) | Scalable app icon and source for both PNGs | `any maskable` |
| [192x192.png](icons/192x192.png) | Apple touch icon in `index.html` and PWA | `any` (default) |
| [512x512.png](icons/512x512.png) | Home screens and launchers | `any maskable` |

These icons and the manifest belong to `index.html`. The embedded FAZ version uses separate branding.

## White-Label / Custom Deployments

Besides the public version, Wortsel has also been adapted as a white-label solution.\
For example, a custom build was created for the German newspaper **Frankfurter Allgemeine Zeitung
(FAZ)**, embedded via `<iframe>` on their site.

The codebase is structured with a **core layer** (shared game logic and Wortsel’s default styles)
and **theme layers** (e.g. `theme-faz.css`).\
This separation allows different skins (branding, typography, colors, icons) while keeping one
maintainable codebase.

Key aspects:

- Shared **game engine and UI components** in `core.css` and JavaScript.
- **Theme overrides** for fonts, scaling, and color schemes.
- Separate HTML entry points (`index.html` for Wortsel, `faz.html` for FAZ).

## License

This project is licensed under **MIT + Commons Clause**.

You are free to:

- read the code
- clone it
- modify it
- use it for personal, educational, or research purposes

You are **not** permitted to:

- sell the Software
- use it in commercial products or services
- use it in advertising-supported services
- offer it as SaaS or a white‑label product

All commercial rights remain with the author.

### White-Label / Brand Assets

The MIT License applies only to the **core codebase** of Wortsel.\
All third-party brand assets (e.g. FAZ logos, fonts, icons, color palettes, or other
partner-specific themes) are **not** covered by this license.\
Such assets remain the property of their respective owners and may only be used with their
permission.

Custom white-label deployments (e.g. the FAZ version of Wortsel) are based on the MIT-licensed core,
but the branding layers are **proprietary** and excluded from open-source distribution.

Enjoy playing! 🎉

## FAQ

**How is Hard Mode different from Wordle’s?** NYT Wordle’s hard mode requires using revealed hints
but still allows reusing gray letters and placing yellow letters again at the same position.
Wortsel’s **strict Hard Mode** disables gray keys and also forbids repeating a yellow letter at the
same position, making it intentionally tougher.

**What data does the community stats feature store?** Only aggregated counts per solution (attempt
buckets 1–6 and fail). No user IDs, IPs, or timestamps are published. The server updates counts
atomically and returns the new distribution immediately for display.

**What data does the personal stats feature store?** Personal stats are stored only in the browser's
`localStorage`. They include aggregated play counts, streaks, average attempts, average efficiency,
and attempt distribution. Clearing browser or site data resets them.

**What do Efficiency and Luck mean?** Efficiency shows how well you narrowed down the list of
possible words. A high value means you picked a word that, on average, rules out a lot of wrong
solutions. Luck means that even a great guess can be unlucky, and a weak guess can be a lucky hit.
This value shows whether the colors you got eliminated more words than statistically expected.

**Does everything work offline?** Gameplay does. Stats and analytics require a connection and are
skipped when offline.

**How are unfinished games stored?**

- **Normal games:** a single global slot per browser profile. Starting another normal game in a
  different tab will overwrite this slot with the most recent progress.
- **Challenge games (`?t=...`):** saved **per word** (one slot per challenge). Multiple challenge
  saves can coexist. Old challenge saves auto-purge after **7 days** of inactivity.
