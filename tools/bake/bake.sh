#!/bin/sh
# Builds the map in Blender, bakes its light and writes the small files the game loads.
# Usage: sh tools/bake/bake.sh <work folder> [samples]
BLENDER="${BLENDER:-$HOME/Tools/blender-5.2.6-windows-x64/blender.exe}"
"$BLENDER" -b --factory-startup -P tools/bake/build_map.py -- "$1" bake "${2:-512}" 2>&1 | grep --line-buffered -E "bake\]|Error|error|File|line " | grep --line-buffered -v "faces$" | cut -c1-300
node tools/optimise-assets.mjs map "$1"
