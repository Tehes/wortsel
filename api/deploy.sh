#!/bin/sh
set -eu

cd "$(dirname "$0")"
# Require an explicit target before publishing to the live Worker.
if [ "${1:-}" = "--production" ]; then
    shift
elif [ "${1:-}" != "--dry-run" ]; then
    echo "Usage: sh api/deploy.sh --dry-run or --production" >&2
    exit 1
fi

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
output="$stage/.cloudflare/output/v1"
worker="$output/workers/default"
mkdir -p "$worker/bundle/api" "$worker/bundle/data"
echo '{"buildContext":{"isPreview":false}}' > "$output/config.json"
cp worker.production.json "$worker/worker.config.json"
cp worker.js analysis.js "$worker/bundle/api/"
cp ../data/curated_words.json ../data/additional_words.json "$worker/bundle/data/"
cd "$stage"
cf deploy --prebuilt --no-provision "$@"
