#!/usr/bin/env bash
set -euo pipefail

version=$(jq -er '.version' src-tauri/tauri.conf.json)
if [[ ! $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]; then
  echo "Expected a stable version (major.minor.patch), got $version." >&2
  exit 1
fi

tag="v$version"
if [[ -n ${PUBLISH_TAG:-} && $PUBLISH_TAG != "$tag" ]]; then
  echo "Requested tag $PUBLISH_TAG must match the packaged version $tag." >&2
  exit 1
fi

for manifest in package.json package-lock.json; do
  jq -e --arg version "$version" '.version == $version' "$manifest" >/dev/null
done
jq -e --arg version "$version" '.packages[""].version == $version' package-lock.json >/dev/null
cargo_version=$(awk -F '"' '/^\[package\]/{package=1; next} /^\[/{package=0} package && /^version[[:space:]]*=/{print $2; exit}' src-tauri/Cargo.toml)
if [[ $cargo_version != "$version" ]]; then
  echo "Cargo.toml version $cargo_version must match $version." >&2
  exit 1
fi

releases=$(gh api --paginate "repos/$GH_REPO/releases?per_page=100" \
  --jq '.[] | [.tag_name, .draft, .prerelease, .target_commitish] | @tsv')
if awk -v tag="$tag" '$1 == tag && $2 == "false" {found=1} END {exit !found}' <<< "$releases"; then
  echo "$tag is already published."
  exit 0
fi

highest=$(awk '$2 == "false" && $3 == "false" && $1 ~ /^v[0-9]+\.[0-9]+\.[0-9]+$/ {print $1}' <<< "$releases" | sort -V | tail -n 1)
make_latest=true
if [[ -n $highest && $(printf '%s\n' "$highest" "$tag" | sort -V | tail -n 1) != "$tag" ]]; then
  if [[ -z ${PUBLISH_TAG:-} ]]; then
    echo "Skipping $tag because $highest is already published."
    exit 0
  fi
  make_latest=false
fi

files=(
  "packages/UpdateFlow-windows/UpdateFlow_${version}_x64-setup.exe"
  "packages/UpdateFlow-linux/deb/UpdateFlow_${version}_amd64.deb"
  "packages/UpdateFlow-linux/appimage/UpdateFlow_${version}_amd64.AppImage"
)
for file in "${files[@]}"; do
  if [[ ! -s $file ]]; then
    echo "Missing or empty release package: $file" >&2
    exit 1
  fi
done

tag_refs=$(git ls-remote --tags origin "refs/tags/$tag" "refs/tags/$tag^{}")
tag_commit=$(awk 'END {print $1}' <<< "$tag_refs")
if [[ -n $tag_commit && $tag_commit != "$GITHUB_SHA" ]]; then
  echo "$tag already points to $tag_commit (expected $GITHUB_SHA)." >&2
  exit 1
fi

bash .github/scripts/sign-updates.sh "${files[@]}"
apt_dir=$(dirname "${files[1]}")
files+=("${files[0]}.sig" "${files[2]}.sig" packages/latest.json
        "$apt_dir/InRelease" "$apt_dir/Packages" "$apt_dir/Packages.gz")

draft_target=$(awk -v tag="$tag" '$1 == tag && $2 == "true" {print $4}' <<< "$releases")
if [[ -z $draft_target ]]; then
  gh release create "$tag" --draft --target "$GITHUB_SHA" --title "UpdateFlow $tag" --generate-notes
elif [[ ${tag_commit:-$draft_target} != "$GITHUB_SHA" ]]; then
  echo "The existing draft for $tag targets a different commit." >&2
  exit 1
fi

# A failed upload leaves the draft private and can be retried with the same commit.
gh release upload "$tag" "${files[@]}" --clobber
gh release edit "$tag" --draft=false --latest="$make_latest"
