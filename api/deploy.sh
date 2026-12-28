#!/bin/sh
set -eu

# Stage only the separate Cloudflare Worker and its word lists.
cd "$(dirname "$0")"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
output="$stage/.cloudflare/output/v1"
worker="$output/workers/default"
mkdir -p "$worker/bundle/api" "$worker/bundle/data"
echo '{"buildContext":{"isPreview":false}}' > "$output/config.json"
cp worker.config.json "$worker/"
cp worker.js analysis.js "$worker/bundle/api/"
cp ../data/curated_words.json ../data/additional_words.json "$worker/bundle/data/"
cd "$stage"
cf deploy --prebuilt --no-provision "$@"
