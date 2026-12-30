#!/usr/bin/env bash
set -Eeuo pipefail
umask 022
export GIT_TERMINAL_PROMPT=0
source "$(dirname "$0")/read-remote.sh"

state=/var/lib/vo1d-visitor
site=/var/www/xvo1d-blog
remote=https://gitee.com/Y1yesh1san/vo1d-blog.git
repo="$state/source.git"
cd "$state"
exec 9>publish.lock
flock -n 9 || exit 0

head_of() {
  remote_read ls-remote --exit-code "$1" refs/heads/main | cut -f1
}
target=$(head_of "$remote")
[[ "$target" =~ ^[a-f0-9]{40}$ ]]
previous=$(cat deployed 2>/dev/null || true)
[[ "$previous" != "$target" ]] || exit 0

# Only publish the same commit as GitHub main, using source fetched from Gitee.
upstream=https://github.com/vo1dPro/vo1d-blog.git
[[ "$(head_of "$upstream")" == "$target" ]] || { echo 'Branch heads differ' >&2; exit 1; }
[[ -d "$repo" ]] || git init --bare "$repo"
remote_read --git-dir="$repo" fetch --no-tags "$remote" refs/heads/main:refs/heads/main
[[ "$(git --git-dir="$repo" rev-parse refs/heads/main)" == "$target" ]]
if [[ -n "$previous" ]]; then
  git --git-dir="$repo" merge-base --is-ancestor "$previous" "$target"
fi

ref=refs/heads/deploy-build
artifact=$(remote_read ls-remote "$remote" "$ref" | cut -f1)
if [[ -z "$artifact" || "$artifact" != "$(remote_read ls-remote "$upstream" "$ref" | cut -f1)" ]]; then
  echo "Waiting for build of $target"
  exit 0
fi
remote_read --git-dir="$repo" fetch --no-tags "$remote" "$ref:$ref"
[[ "$(git --git-dir="$repo" rev-parse "$ref")" == "$artifact" ]]
[[ "$(git --git-dir="$repo" show "$artifact:SOURCE_REVISION")" == "$target" ]] || exit 0
exec 8</usr/local/lib/vo1d-visitor
flock -w 600 8
work=$(mktemp -d "$state/build.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
git --git-dir="$repo" archive "$artifact" dist | tar -x -C "$work"
echo "Fetched build $artifact for $target from Gitee"
dist="$work/dist"
test -s "$dist/index.html"
grep -q '/assets/index-' "$dist/index.html"
grep -qF 'https://api.xvo1d.net' "$dist"/assets/index-*.js
test -z "$(find "$dist" -type l -print -quit)"
[[ "$(head_of "$remote")" == "$target" && "$(head_of "$upstream")" == "$target" ]] || exit 0

# Keep older hashed assets available for cached pages and rollback.
test -s "$site/index.html"
cp "$site/index.html" previous.html
rsync -r --checksum --exclude=/index.html --chmod=D755,F644 "$dist/" "$site/"
install -m 644 "$dist/index.html" "$site/index.html.next"
rollback() {
  trap - ERR INT TERM
  install -m 644 previous.html "$site/index.html.next"
  mv -f "$site/index.html.next" "$site/index.html"
  echo 'Restored previous entry' >&2
  exit 1
}
trap rollback ERR INT TERM
mv -f "$site/index.html.next" "$site/index.html"
verify_file() {
  curl --fail --silent --show-error --max-time 15 --resolve xvo1d.net:443:127.0.0.1 "https://xvo1d.net/${1#index.html}" | cmp - "$dist/$1"
}
verify_file index.html
for asset in "$dist"/assets/index-*.{js,css}; do
  verify_file "${asset#"$dist"/}"
done
printf '%s\n' "$target" > deployed.next
mv -f deployed.next deployed
trap - ERR INT TERM
echo "Published $target"
