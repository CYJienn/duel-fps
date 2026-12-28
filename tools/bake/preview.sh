#!/bin/sh
# Draws the preview pictures of the map in Blender. Usage: tools/bake/preview.sh <work folder> [samples] [views]
BLENDER="${BLENDER:-$HOME/Tools/blender-5.2.6-windows-x64/blender.exe}"
"$BLENDER" -b --factory-startup -P tools/bake/build_map.py -- "$1" preview "${2:-48}" ${3:+"$3"} 2>&1 | grep -E "bake\]|Error|error|File|line " | cut -c1-400
