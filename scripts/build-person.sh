#!/bin/sh
# Turn a generated character file into the one the game ships: texture shrunk, and the shared
# standing and running clips (from the first Rosa) retargeted onto it beside its own walk.
#
#   scripts/build-person.sh raw.glb name idle.glb run.glb     # writes public/models/people/name.glb
set -eu
raw="$1"; name="$2"; idle="$3"; run="$4"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
pnpm -s tsx scripts/shrink-model.ts "$raw" "$work/small.glb"
pnpm -s tsx scripts/merge-clips.ts "$work/small.glb" "public/models/people/$name.glb" "idle=$idle" "run=$run" --name walk --retarget
