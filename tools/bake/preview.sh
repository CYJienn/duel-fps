#!/bin/sh
# Draws the preview pictures of a map in Blender. Usage: tools/bake/preview.sh <depot | harbour | oldtown> <work folder> [samples] [views]
BLENDER="${BLENDER:-$HOME/Tools/blender-5.2.6-windows-x64/blender.exe}"
if [ "$1" = depot ]; then script=build_map.py; first=""; else script=outdoor.py; first="$1"; fi
"$BLENDER" -b --factory-startup -P "tools/bake/$script" -- $first "$2" preview "${3:-48}" ${4:+"$4"} 2>&1 | grep -E "bake\]|Error|error|File|line " | cut -c1-400
