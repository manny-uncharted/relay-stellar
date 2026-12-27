#!/bin/sh
set -eu
ffmpeg=$(node -p "require('@ffmpeg-installer/ffmpeg').path")
"$ffmpeg" -n -hide_banner -loglevel error -i "${1:?Pass the recorded WebM file}" -vf "pad=1280:1024:0:0:color=0x103932,subtitles=scripts/relay.srt:force_style='FontName=Arial,FontSize=9,MarginV=8,Outline=0,Shadow=0,PrimaryColour=&H00FFFFFF,Alignment=2'" -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -movflags +faststart public/relay.mp4
