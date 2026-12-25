#!/bin/sh
# 用 open 启动，麦克风授权才会记在 Godot 名下（直接跑二进制会算到终端头上）
cd "$(dirname "$0")" || exit 1
if [ ! -d /Applications/Godot.app ]; then
	echo "请先安装 Godot 4.7 或更新版本到「应用程序」。"
	exit 1
fi
if [ ! -d .godot/imported ]; then
	echo "第一次打开，先准备素材，稍等一下…"
	/Applications/Godot.app/Contents/MacOS/Godot --headless --path "$PWD" --import
fi
open -na /Applications/Godot.app --args --path "$PWD"
