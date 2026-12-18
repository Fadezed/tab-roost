#!/bin/sh
# Build the Chrome Web Store package from an explicit file list, so local files
# (systems.local.json), docs and design work can never slip in.
set -eu
cd "$(dirname "$0")/.."
version=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
files="manifest.json background.js common.js i18n.js popup.html popup.css popup.js
options.html options.css options.js icons/16.png icons/32.png icons/48.png icons/128.png
_locales/en/messages.json _locales/zh_CN/messages.json"
out="dist/tab-roost-$version.zip"
tmp="dist/.tab-roost-$version.tmp.zip"
mkdir -p dist
rm -f "$tmp"
# shellcheck disable=SC2086
zip -qX "$tmp" $files
# The package must hold exactly the listed files.
packed=$(unzip -Z1 "$tmp" | sort)
wanted=$(printf '%s\n' $files | sort)
if [ "$packed" != "$wanted" ]; then
  echo "package contents differ from the file list" >&2
  rm -f "$tmp"
  exit 1
fi
mv "$tmp" "$out"
echo "$out"
unzip -l "$out" | tail -1
