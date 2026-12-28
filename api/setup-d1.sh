#!/bin/sh
set -eu

cd "$(dirname "$0")"
# A bare command must never modify live game statistics.
if [ "${1:-}" = "--production" ]; then
    shift
elif [ "${1:-}" != "--dry-run" ]; then
    echo "Usage: sh api/setup-d1.sh --dry-run or --production" >&2
    exit 1
fi

database=$(deno eval '
    const config = JSON.parse(Deno.readTextFileSync("worker.production.json"));
    console.log(config.env.DB.id);
')

# Retired words retain their counters for historical results.
batch=$(deno eval '
    import curated from "../data/curated_words.json" with { type: "json" };
    const words = curated.map(word => word.trim().toUpperCase().normalize("NFC"));
    if (!words.length || words.some(word => word.length !== 5)) {
        throw new Error("Invalid solution list");
    }
    const params = [JSON.stringify(words)];
    console.log(JSON.stringify([
        {
            sql: `UPDATE words SET active = 0
                WHERE active = 1 AND word NOT IN (SELECT value FROM json_each(?1))`,
            params,
        },
        {
            sql: `INSERT INTO words (word) SELECT value FROM json_each(?1) WHERE true
                ON CONFLICT(word) DO UPDATE SET active = 1 WHERE active = 0`,
            params,
        },
    ]));
')

cf d1 query "$database" --sql "$(cat schema.sql)" "$@"
cf d1 query "$database" --batch "$batch" "$@"
