#!/usr/bin/env bash
# Test both versions against exactly the same checkout, APK and Remote.java.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "${RUNNER_TEMP:-/tmp}/resume-tmux.XXXXXXXX")
trap 'python3 -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$tmp"' EXIT
sha=16216bd0877170dfcc64157085ba9013610b12b082548c7c9542cc0103198951
archive="$tmp/tmux-3.5a.tar.gz"
curl -fsSL --retry 2 --max-time 90 https://deb.debian.org/debian/pool/main/t/tmux/tmux_3.5a.orig.tar.gz -o "$archive" ||
  curl -fsSL --retry 3 --max-time 90 https://github.com/tmux/tmux/releases/download/3.5a/tmux-3.5a.tar.gz -o "$archive"
echo "$sha  $archive" | sha256sum --check
tar -xzf "$archive" -C "$tmp"
(cd "$tmp/tmux-3.5a"; ./configure --quiet; make -s -j2)
mkdir "$tmp/bin"
ln -s "$tmp/tmux-3.5a/tmux" "$tmp/bin/tmux"

for version in 3.4 3.5a; do
  if [[ $version == 3.5a ]]; then export PATH="$tmp/bin:$PATH"; fi
  # Ubuntu 24.04 supplies 3.4. An unexpected version must not masquerade as coverage.
  actual=$(tmux -V)
  [[ "$actual" == "tmux $version" ]] || { echo "Expected tmux $version, got $actual" >&2; exit 1; }
  out=build/ci/tmux-"$version"
  mkdir -p "$out"
  echo "$actual" | tee "$out/version.txt"
  timeout 60 node tests/history.cjs | tee "$out/history.txt"
  for round in {1..5}; do
    echo "$actual race round $round"
    timeout 60 node tests/functional/resume-race.cjs | tee "$out/race-$round.txt"
  done
  timeout 90 bash tests/functional/resume-ssh/check.sh | tee "$out/ssh.txt"
done
