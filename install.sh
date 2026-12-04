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
# Backups live outside the scanned directories: Pi loads every extension directory
# under extensions/, so a stale <name>.bak-*/ copy would race the fresh install.
BACKUP_DIR="$DEST/.backups"

backup() {
	local target="$1"
	if [ -e "$target" ] && [ ! -L "$target" ]; then
		mkdir -p "$BACKUP_DIR"
		mv "$target" "$BACKUP_DIR/$(basename "$target").bak-$STAMP"
		echo "  backed up $(basename "$target") -> .backups/$(basename "$target").bak-$STAMP"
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

# Optional agent definitions (subagent roles, including CLI transports).
if [ -d "$SRC/agents" ]; then
	mkdir -p "$DEST/agents"
	for f in "$SRC"/agents/*.md; do
		[ -f "$f" ] || continue
		name="$(basename "$f")"
		backup "$DEST/agents/$name"
		cp "$f" "$DEST/agents/$name"
		echo "  installed agents/$name"
	done
fi

cat <<'EOF'

Done. Next:
  1. Authenticate (keys are never stored in this repo):
       pi auth login <provider>
  2. Reload Pi: run /reload in an active session, or restart Pi.
EOF
