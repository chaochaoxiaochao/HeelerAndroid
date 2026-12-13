#!/usr/bin/env bash
# Install a self-contained OMP in a new temporary directory. Skip lifecycle scripts.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
mkdir "$1"
cp "$here"/package*.json "$1/"
cd "$1"
npm ci --ignore-scripts --omit=dev --no-audit --no-fund
extract_package() {
  local scope=$1 name=$2 version=$3 sha512=$4 dest=$5
  curl -fsSL --retry 3 --max-time 100 "https://registry.npmjs.org/$scope/$name/-/$name-$version.tgz" -o package.tgz
  [[ "$(openssl dgst -sha512 -binary package.tgz | openssl base64 -A)" = "$sha512" ]]
  mkdir -p "$dest"
  tar -xzf package.tgz --strip-components=1 -C "$dest"
}
extract_package @oven bun-linux-x64 1.4.5 'IWX9BELoGHAUtMonkeSaNaZwXzRk+oDw6Mk+HBFXd3KHYIBNBsIGRupMZPcgNoDbJpLu6gAJjIoIVPZtt1aJ1g==' runtime
extract_package @oh-my-pi pi-coding-agent 19.6.0 'tl1PhcMdj3RoTDKfifmX8npreQKE4TzYcjX/2lgubh3vQVNBMOLkgKoOK/VEzI2jiLUvfH19WlsjwUMrV3OSbw==' package
extract_package @oh-my-pi pi-natives 19.6.0 'k5My59W3lG4YZPR9It4m4etAWFZ7dHCMxh9t3MwBQu7s4Z39HIw4MvYiBQoEn7FVjAoShfbnj+F2q9prHkzCog==' node_modules/@oh-my-pi/pi-natives
extract_package @oh-my-pi pi-natives-linux-x64 19.6.0 't3B0nmKzCApe2BtQ5BJWSThPsowGO+iq+kdF5fiDpYl1ojS54EwuC5j0OgFPzAM9kM/UDvY1ozM6QtIv4netGw==' node_modules/@oh-my-pi/pi-natives-linux-x64
