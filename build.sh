#!/bin/bash
# Build script
set -eo pipefail

build_tag=$1
name='ui-static'
node=$2
org=$3

# The Dockerfile's `RUN --mount=type=cache` lines need BuildKit. It is the default only from
# Docker 23; on an older daemon the legacy builder rejects those lines and the build fails.
export DOCKER_BUILDKIT=1

docker build -f Dockerfile --label commitHash=$(git rev-parse --short HEAD) -t ${org}/${name}:${build_tag} .
echo {\"image_name\" : \"${name}\", \"image_tag\" : \"${build_tag}\", \"node_name\" : \"$node\"} > metadata.json
