"""Turns the pictures of record.mjs into a video. Run by Blender, which brings its own encoder:
blender -b --factory-startup -P tools/demo/encode.py -- <folder with pictures> <video.mp4> [pictures per second] [quality]"""
import glob
import os
import sys

import bpy

folder, target, *rest = sys.argv[sys.argv.index('--') + 1:]
rate = int(rest[0]) if rest else 30
files = sorted(os.path.basename(f) for f in glob.glob(os.path.join(folder, '*.jpg')))

scene = bpy.context.scene
editor = scene.sequence_editor_create()
strips = editor.strips
strip = strips.new_image('demo', os.path.join(os.path.abspath(folder), files[0]), 1, 1)
for f in files[1:]:
    strip.elements.append(f)
strip.frame_final_duration = len(files)
size = strip.elements[0]
r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = size.orig_width, size.orig_height, 100
r.fps = rate
scene.frame_start, scene.frame_end = 1, len(files)
# The pictures already look as they should.
scene.view_settings.view_transform = 'Standard'
r.image_settings.media_type = 'VIDEO'
r.image_settings.file_format = 'FFMPEG'
v = r.ffmpeg
v.format, v.codec, v.audio_codec = 'MPEG4', 'H264', 'NONE'
v.constant_rate_factor = rest[1] if len(rest) > 1 else 'VERYLOW'
v.ffmpeg_preset = 'BEST'
v.gopsize = rate * 2
r.use_file_extension = False
r.filepath = os.path.abspath(target)
bpy.ops.render.render(animation=True)

print('VIDEO', len(files), 'pictures', os.path.getsize(r.filepath), 'bytes')
