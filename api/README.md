# Wortsel API

The Cloudflare Workers share [worker.js](worker.js) and [analysis.js](analysis.js).
Each has a separate D1 database in Western Europe. The deployment scripts default to test.

| Target | Worker URL | D1 binding `DB` | Configuration |
| --- | --- | --- | --- |
| Test | https://wortsel-test.tehes.workers.dev | wortsel-test | [worker.config.json](worker.config.json) |
| Production | https://wortsel.tehes.workers.dev | wortsel | [worker.production.json](worker.production.json) |

The origin allowlist controls browser access and does not authenticate callers.
Never submit synthetic game results to production.

## Legacy clients

[main.js](main.js) runs on Deno Deploy at https://wortsel.tehes.deno.net and forwards
`/next`, `/next-batch`, `/stats` and `/analyze` to the production Worker. Older Wortsel
clients and the separately hosted FAZ Wörtchen can keep using this address until updated.
Verify that the FAZ deployment can reach the Worker directly before retiring the proxy.
[Deno Deploy](https://docs.deno.com/deploy/) is scheduled to shut down in April 2027.

On 2026-12-28, 2,273,639 game results across 1,271 words were copied from Deno KV to D1.
The 49 retired words remain available for statistics only. The production-only
`deno_total` column records each imported total and is ignored by the Worker. D1 is the sole
source of truth. Do not roll back to the KV writer or retry a stats POST on proxy errors.
Check for HTTP 200, `X-Wortsel-Backend: cloudflare` and the matching CORS origin.

```sh
curl -i -H "Origin: https://www.faz.net" 'https://wortsel.tehes.deno.net/stats?solution=FASER'
```

## Verify the Workers

Run from the repository root with Deno installed.

```sh
deno run --no-lock --allow-net=wortsel-test.tehes.workers.dev api/check-worker.js
deno run --no-lock --allow-net=wortsel.tehes.workers.dev api/check-worker.js --production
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
  Each Worker instance builds a shared index of letter patterns from the bundled lists
  and retains up to 256 normal-mode entropy ranges in memory. Analysis never accesses D1.

## Database and word lists

Check the target configuration before running setup. The setup script uses the local Deno
CLI to read the JSON files and the Cloudflare CLI to apply [schema.sql](schema.sql) and
synchronize the curated list. Existing counters are preserved. Removed words become
inactive and remain available in the statistics.

```sh
cf auth whoami
sh api/setup-d1.sh --dry-run
sh api/setup-d1.sh
sh api/setup-d1.sh --production --dry-run
sh api/setup-d1.sh --production
```

Repeat the sync for both targets when changing the curated list. Workers Builds deploys
code and bundled data only. It never runs database setup. When either list changes,
recompute the opening range in `analysis.js`, update its version and refresh the expected
scores in the check.

## Cloudflare deployment

Both Workers use Workers Builds with `Tehes/wortsel` on `master`, automatic builds on,
previews off, root `/` and an empty build command. The deploy commands are
`npx --yes --package=cf@1.2.0 -- sh api/deploy.sh` for test and
`npx --yes --package=cf@1.2.0 -- sh api/deploy.sh --production` for production.

Each Worker watches its own configuration plus `api/worker.js`, `api/analysis.js`,
`api/deploy.sh`, `data/curated_words.json` and `data/additional_words.json`. Keep both
manifests, the staging script and watch paths aligned. The Worker package excludes
`api/main.js` and both clients.

```sh
cf workers scripts search --name wortsel
cf builds workers get 9f5c5033ad144732a9603ebe64950d95
cf builds list --worker 9f5c5033ad144732a9603ebe64950d95 --per-page 5
cf builds list --worker 9ac5f9ba4c3c4deabff3c8d16be11a87 --per-page 5
```

After a relevant push, verify the successful push event for that commit and run the
read-only checks before releasing dependent clients. For recovery, use
`sh api/deploy.sh --dry-run` and then `sh api/deploy.sh`. To target production, add
`--production` as the first argument to both commands. Manual deployments include
local uncommitted changes.
