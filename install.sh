#!/usr/bin/env bash
# Install this Pi setup into the Pi agent directory.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="${PI_AGENT_DIR:-$HOME/.pi/agent}"
STAMP="$(date +%Y%m%d-%H%M%S)"

if ! command -v pi >/dev/null 2>&1; then
	echo "error: 'pi' not found on PATH. Install Pi first: https://github.com/earendil-works/pi" >&2
	exit 1
fi

mkdir -p "$DEST"

backup() {
	local target="$1"
	if [ -e "$target" ] && [ ! -L "$target" ]; then
		mv "$target" "$target.bak-$STAMP"
		echo "  backed up $(basename "$target") -> $(basename "$target").bak-$STAMP"
	fi
}

echo "Installing into $DEST"
for f in settings.json models.json; do
	[ -f "$SRC/$f" ] || continue
	backup "$DEST/$f"
	cp "$SRC/$f" "$DEST/$f"
	echo "  installed $f"
done

if [ -d "$SRC/extensions" ]; then
	mkdir -p "$DEST/extensions"
	for dir in "$SRC"/extensions/*/; do
		[ -d "$dir" ] || continue
		name="$(basename "$dir")"
		backup "$DEST/extensions/$name"
		cp -R "$dir" "$DEST/extensions/$name"
		echo "  installed extensions/$name"
	done
fi

cat <<'EOF'

Done. Next:
  1. Authenticate (keys are never stored in this repo):
       pi auth login <provider>
  2. Reload Pi: run /reload in an active session, or restart Pi.
EOF
