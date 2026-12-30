#!/bin/sh
# Builds a map in Blender, bakes its light and writes the small files the game loads.
# Usage: sh tools/bake/bake.sh <depot | harbour | oldtown> <work folder> [samples]
BLENDER="${BLENDER:-$HOME/Tools/blender-5.2.6-windows-x64/blender.exe}"
if [ "$1" = depot ]; then set -- "$1" "$2" "${3:-512}" build_map.py ""; else set -- "$1" "$2" "${3:-512}" outdoor.py "$1"; fi
"$BLENDER" -b --factory-startup -P "tools/bake/$4" -- $5 "$2" bake "$3" 2>&1 | grep --line-buffered -E "bake\]|Error|error|File|line " | grep --line-buffered -v "faces$" | cut -c1-300
node tools/optimise-assets.mjs map "$2" "$1"
