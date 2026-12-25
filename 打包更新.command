#!/bin/sh
# 双击：把 GitHub 上最新的代码打包好，装到这台 Mac 的「应用程序」里并打开。已经打过包就直接装。
# 用 gh 下载的不会被 macOS 拦成「无法验证开发者」，从网页下载的会。
cd "$(dirname "$0")" || exit 1
stop() { echo "$1"; exit 1; }
command -v gh >/dev/null || stop "先装 GitHub 命令行：brew install gh，再运行 gh auth login"

new=$(gh api 'repos/{owner}/{repo}/commits/main' --jq .sha) || stop "连不上 GitHub，或者还没登录：gh auth login"
old=$(gh release view --json targetCommitish --jq .targetCommitish 2>/dev/null)
if [ "$new" != "$old" ]; then
	echo "有新代码，开始打包，大约几分钟…"
	last=$(gh run list -w package.yml -L 1 --json databaseId --jq '.[0].databaseId // 0')
	gh workflow run package.yml || stop "没能开始打包"
	id=$last
	for _ in $(seq 30); do
		sleep 2
		id=$(gh run list -w package.yml -L 1 --json databaseId --jq '.[0].databaseId // 0')
		[ "$id" != "$last" ] && break
	done
	[ "$id" != "$last" ] || stop "打包一直没排上，去 GitHub 的 Actions 页看看"
	gh run watch "$id" --exit-status --interval 10 >/dev/null || stop "打包没成功：gh run view $id --log-failed 看原因"
fi

tmp=$(mktemp -d) && trap 'rm -rf "$tmp"' EXIT
gh release download -p '*.zip' -D "$tmp" && ditto -xk "$tmp"/*.zip "$tmp/app" || stop "下载没成功"
[ -d "$tmp/app/乐器陪练.app" ] || stop "包里没有乐器陪练.app"
osascript -e 'quit app "乐器陪练"' 2>/dev/null
rm -rf "/Applications/乐器陪练.app" && mv "$tmp/app/乐器陪练.app" /Applications/ && open "/Applications/乐器陪练.app" && echo "装好了：$(gh release view --json tagName --jq .tagName)"
