#!/usr/bin/env bash
set -euo pipefail

version=$(jq -er '.version' src-tauri/tauri.conf.json)
windows=$1
deb=$2
appimage=$3
base="https://github.com/$GH_REPO/releases/download/v$version"
: "${TAURI_SIGNING_PRIVATE_KEY:?Missing updater key}"
: "${UPDATEFLOW_APT_SIGNING_KEY:?Missing APT key}"

[[ $(dpkg-deb -f "$deb" Package) == update-flow ]]
[[ $(dpkg-deb -f "$deb" Version) == "$version" ]]
[[ $(dpkg-deb -f "$deb" Architecture) == amd64 ]]

for file in "$windows" "$appimage"; do
  node_modules/.bin/tauri signer sign --password "" "$file" >/dev/null
done
unset TAURI_SIGNING_PRIVATE_KEY

jq -n --arg version "$version" \
  --arg windows "$base/${windows##*/}" --rawfile winSig "$windows.sig" \
  --arg linux "$base/${appimage##*/}" --rawfile linuxSig "$appimage.sig" \
  '{version: $version, platforms: {
    "windows-x86_64": {url: $windows, signature: ($winSig | rtrimstr("\n"))},
    "linux-x86_64": {url: $linux, signature: ($linuxSig | rtrimstr("\n"))}
  }}' > packages/latest.json

# Flat APT archive. All files become visible together when the draft is published.
export GNUPGHOME
GNUPGHOME=$(mktemp -d)
trap 'rm -rf "$GNUPGHOME"' EXIT
gpg --batch --import <<< "$UPDATEFLOW_APT_SIGNING_KEY"
unset UPDATEFLOW_APT_SIGNING_KEY
gpg --batch --dearmor < src-tauri/resources/updateflow.asc > "$GNUPGHOME/public.gpg"
(
  cd "$(dirname "$deb")"
  apt-ftparchive packages . > Packages
  gzip -n -c Packages > Packages.gz
  apt-ftparchive -o APT::FTPArchive::Release::Origin=UpdateFlow release . > "$GNUPGHOME/Release"
  gpg --batch --yes --clearsign --output InRelease "$GNUPGHOME/Release"
  gpgv --keyring "$GNUPGHOME/public.gpg" InRelease
)
