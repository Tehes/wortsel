# Wortsel API

[main.js](main.js) remains the production Deno Deploy backend for Wortsel and the FAZ
edition. Both clients use `https://wortsel.tehes.deno.net`.

[worker.js](worker.js) runs separately at `https://wortsel-test.tehes.workers.dev`.
Its D1 binding `DB` points to `wortsel-test` in Western Europe. This public test instance
has its own counters. No production results are copied, forwarded or synchronized.
The origin allowlist controls browser access and does not authenticate callers.

## Verify the test Worker

Run from the repository root with Deno installed.

```sh
deno run --no-lock --allow-net=wortsel-test.tehes.workers.dev api/check-worker.js
```

The check covers health, CORS, word selection, statistics and both analysis modes.
It submits no game results. For a manual test of a completed game, use only the test host.
Each successful POST increments the test counters.

```sh
curl -i -H "Origin: https://tehes.github.io" -H "Content-Type: application/json" \
    -d '{"solution":"FASER","attempts":3}' https://wortsel-test.tehes.workers.dev/stats
curl -i 'https://wortsel-test.tehes.workers.dev/stats?solution=FASER'
```

- `GET /health` requires an allowed origin. The word and stats GET routes also support
  direct requests without an Origin header.
- `GET /next` and `GET /next-batch` sample the lowest count tiers using the
  `word_ranking` index. All words tied with the last eligible word enter the draw.
- `POST /stats` updates an existing word and returns its distribution in one SQL statement.
  Unknown solution keys are rejected. `GET /stats?all=1` exports only played words.
- `POST /analyze` uses [analysis.js](analysis.js) and accepts up to six guesses.
  It runs on the Worker without accessing D1. The Deno implementation remains independent.
  Recheck CPU usage under representative traffic before considering a client cutover.

## Database and word lists

Check the target in [worker.config.json](worker.config.json) before running setup.
The setup script uses the local Deno CLI to read the JSON files and the Cloudflare CLI
to apply [schema.sql](schema.sql) and synchronize the curated list. Existing counters
are preserved. Removed words become inactive and remain available in the statistics.

```sh
cf auth whoami
sh api/setup-d1.sh --dry-run
sh api/setup-d1.sh
```

Repeat the sync when changing the curated list. Workers Builds deploys code and bundled
data only. It never runs database setup. When either list changes, recompute the opening
range in `analysis.js`, update its version and refresh the expected scores in the check.
Keep the Deno release and its word list versions separate during parallel testing.

## Cloudflare deployment

Workers Builds is connected to `Tehes/wortsel` on `master` for the Worker `wortsel-test`.
Automatic builds are enabled and previews are disabled. The root is `/`, the build
command is empty and the deploy command is `npx --yes --package=cf@1.2.0 -- sh api/deploy.sh`.

Watch paths are `api/worker.js`, `api/analysis.js`, `api/worker.config.json`, `api/deploy.sh`,
`data/curated_words.json` and `data/additional_words.json`. Keep the manifest, staging
script and watch paths aligned. The Worker package excludes `api/main.js` and both clients.

```sh
cf workers scripts search --name wortsel-test
cf builds workers get 9ac5f9ba4c3c4deabff3c8d16be11a87
cf builds list --worker 9ac5f9ba4c3c4deabff3c8d16be11a87 --per-page 5
```

After a relevant push, verify the successful push event for that commit and run the
read-only check. For first deployment or recovery, use `sh api/deploy.sh --dry-run`
and then `sh api/deploy.sh`. A manual deployment includes local uncommitted changes.
