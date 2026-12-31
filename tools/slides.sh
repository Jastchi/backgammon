#!/bin/sh
# Makes the pictures in docs/fair-dice.md from the slides in docs/fair-dice/index.html. Run it after changing a slide.
# Needs Google Chrome and: brew install imagemagick webp
set -eu
cd "$(dirname "$0")/.."
chrome=${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# The number of the slide, and the name of its picture
while read -r slide name; do
  "$chrome" --headless --user-data-dir="$tmp/profile" --no-first-run --hide-scrollbars --window-size=1280,720 --force-device-scale-factor=1.25 \
    --virtual-time-budget=2000 --screenshot="$tmp/$name.png" "file://$PWD/docs/fair-dice/index.html?picture#$slide" </dev/null 2>/dev/null
  magick "$tmp/$name.png" -fuzz 1% -trim +repage -bordercolor '#f4f5f5' -border 40 "$tmp/$name-cut.png"
  cwebp -quiet -metadata none -q 88 "$tmp/$name-cut.png" -o "docs/images/$name.webp"
  echo "docs/images/$name.webp"
done <<END
3 fair-steps
4 fair-dice
5 fair-check
END
