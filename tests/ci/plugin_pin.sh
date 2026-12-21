#!/bin/bash
# The app installs the plugin by commit. Fail early if that commit can no
# longer be fetched, or no longer holds the version the app was tested with.
set -euo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "::error::$*" >&2; exit 1; }
line=$(grep -m1 '^const pinnedPlugin = ' assets/plugins.js) || fail "assets/plugins.js 中没有 pinnedPlugin"
version=$(sed -nE 's/.*version: "([0-9]+\.[0-9]+\.[0-9]+)".*/\1/p' <<<"$line")
commit=$(sed -nE 's/.*commit: "([0-9a-f]{40})".*/\1/p' <<<"$line")
[[ -n $version && -n $commit ]] || fail "无法读取 pinnedPlugin 的版本或提交"
repo=${PLUGIN_REPO:-https://github.com/ZingerLittleBee/Heeler.git}
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
git -C "$d" init -q
git -C "$d" -c protocol.version=2 fetch -q --depth 1 "$repo" "$commit" ||
  fail "无法拉取锁定的插件提交 $commit"
[[ $(git -C "$d" rev-parse FETCH_HEAD) == "$commit" ]] || fail "拉取到的提交不是 $commit"
manifest=$(git -C "$d" show "$commit:herdr-plugin.toml") || fail "$commit 中没有 herdr-plugin.toml"
grep -qx 'id = "heeler"' <<<"$manifest" || fail "插件 ID 不是 heeler"
grep -qx "version = \"$version\"" <<<"$manifest" || fail "$commit 的插件版本不是 $version"
for file in package.json package-lock.json src/sidebar-hook.js src/pair-action.js; do
  git -C "$d" cat-file -e "$commit:$file" 2>/dev/null || fail "$commit 中缺少 $file"
done
echo "plugin pin: heeler $version @ $commit"
