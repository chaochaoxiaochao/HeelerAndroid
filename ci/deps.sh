#!/usr/bin/env bash
# Keep the Maven downloads for the local SSH tests outside the Git tree.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p libs build/host
fetch_jar() {
  local digest="$1" gav="$2" folder="$3" group name version jar path tmp
  IFS=: read -r group name version <<< "$gav"
  jar="$name-$version.jar"
  path="$folder/$jar"
  if [[ ! -f "$path" ]]; then
    tmp="$(mktemp "$folder/.jar.XXXXXX")"
    curl --fail --silent --show-error --location --retry 3 --max-time 90 \
      "https://repo.maven.apache.org/maven2/${group//./\/}/$name/$version/$jar" -o "$tmp"
    echo "$digest  $tmp" | sha256sum --check --status
    mv "$tmp" "$path"
  fi
  echo "$digest  $path" | sha256sum --check
}
while read -r digest gav; do
  fetch_jar "$digest" "$gav" libs
done < gradle/libraries.txt
fetch_jar 3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796 org.json:json:20250517 build/host
