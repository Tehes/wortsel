#!/bin/sh
set -eu

# Keep test deployments isolated unless production is explicitly selected.
cd "$(dirname "$0")"
config=worker.config.json
if [ "${1:-}" = "--production" ]; then
    config=worker.production.json
    shift
fi
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
output="$stage/.cloudflare/output/v1"
worker="$output/workers/default"
mkdir -p "$worker/bundle/api" "$worker/bundle/data"
echo '{"buildContext":{"isPreview":false}}' > "$output/config.json"
cp "$config" "$worker/worker.config.json"
cp worker.js analysis.js "$worker/bundle/api/"
cp ../data/curated_words.json ../data/additional_words.json "$worker/bundle/data/"
cd "$stage"
cf deploy --prebuilt --no-provision "$@"
