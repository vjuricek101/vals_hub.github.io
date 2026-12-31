#!/usr/bin/env bash
# sync-courses.sh — copy Val's course pages into content/<course>/ for the notes desk.
#
#   tools/sync-courses.sh   # or: npm run sync              # every class (cs217 ee180 ee292a ee272 physics41 ee102a chinese)
#   tools/sync-courses.sh   # or: npm run sync ee180        # just one
#   CLASSES_DIR=/path/to/classes tools/sync-courses.sh   # or: npm run sync
#
# Reads   <classes>/<course>/html/<page>_coursepage.html  and  <classes>/<course>/html/clips/*.{mp4,jpg,...}
#         (<page> is the course id, except physics41 → ph41)
# Writes  content/<course>/<course>_coursepage.html  and  .../clips/
#
# The sources are READ-ONLY: this script only reads them. It is idempotent (unchanged files are skipped), and
# it only ever deletes stale media files inside content/<course>/clips/. content/ is a copy and is gitignored.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORLD="$(cd "$HERE/.." && pwd)"
DEST_ROOT="$WORLD/content"
# personal_web → ../.. is the folder that holds classes/
SRC_ROOT="${CLASSES_DIR:-$(cd "$WORLD/../.." && pwd)/classes}"
MEDIA_RE='\.(mp4|webm|m4v|jpg|jpeg|png|gif|svg|webp|vtt)$'

# safety: only ever write into the content/ folder of this repo (identified by its tools/sync-courses.sh)
[ "$(basename "$DEST_ROOT")" = content ] && [ -f "$WORLD/tools/sync-courses.sh" ] && [ -f "$WORLD/package.json" ] \
  || { echo "sync-courses: refusing to write to unexpected path: $DEST_ROOT" >&2; exit 1; }
[ -d "$SRC_ROOT" ] || { echo "sync-courses: no classes folder at $SRC_ROOT (set CLASSES_DIR)" >&2; exit 1; }

if [ "$#" -gt 0 ]; then COURSES=("$@"); else COURSES=(cs217 ee180 ee292a ee272 physics41 ee102a chinese); fi

# a course whose page file isn't named after its folder
page_name() { case "$1" in physics41) echo ph41 ;; *) echo "$1" ;; esac; }

# copy $1 → $2 only when missing or different; prints 1 if it copied
put() {
  if [ -f "$2" ] && cmp -s "$1" "$2"; then echo 0; return; fi
  cp "$1" "$2.tmp.$$" && chmod 644 "$2.tmp.$$" && mv -f "$2.tmp.$$" "$2"
  echo 1
}

status=0
for c in "${COURSES[@]}"; do
  if ! [[ "$c" =~ ^[a-z0-9]+$ ]]; then echo "sync-courses: skipping odd course id '$c'" >&2; status=1; continue; fi
  src="$SRC_ROOT/$c/html"
  page="$src/$(page_name "$c")_coursepage.html"
  if [ ! -f "$page" ]; then echo "sync-courses: $c — no course page at $page, skipped" >&2; [ "$#" -eq 0 ] || status=1; continue; fi   # a class may not have its page yet

  dest="$DEST_ROOT/$c"
  mkdir -p "$dest/clips"
  copied=$(put "$page" "$dest/${c}_coursepage.html")
  kept=0

  if [ -d "$src/clips" ]; then
    # media files at the top of clips/ (the page loads clips/<name>.mp4 + .jpg); generator scripts in subfolders are skipped
    while IFS= read -r -d '' f; do
      name="$(basename "$f")"
      [[ "$name" =~ $MEDIA_RE ]] || continue
      copied=$((copied + $(put "$f" "$dest/clips/$name")))
      kept=$((kept + 1))
    done < <(find "$src/clips" -maxdepth 1 -type f -print0)

    # remove media that no longer exists upstream — only inside content/<course>/clips, only plain file names
    while IFS= read -r -d '' f; do
      name="$(basename "$f")"
      if [ ! -f "$src/clips/$name" ]; then rm -f -- "$dest/clips/$name"; echo "  removed stale clips/$name"; fi
    done < <(find "$dest/clips" -maxdepth 1 -type f -print0)
  fi

  size="$(du -sh "$dest" | cut -f1)"
  echo "sync-courses: $c — page + $kept clip files, $copied updated, $size in content/$c"
done
exit $status
