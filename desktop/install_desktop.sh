#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="$HOME/.local/share/codeorbit"
BIN_DIR="$HOME/.local/bin"
APPS_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"

if [[ ! -d "$REPO_DIR/dist" ]]; then
  echo "Building CodeOrbit web bundle..."
  (cd "$REPO_DIR" && npm run build)
fi

mkdir -p "$APP_DIR" "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"

cp "$SCRIPT_DIR/codeorbit_desktop.py" "$APP_DIR/codeorbit_desktop.py"
chmod +x "$APP_DIR/codeorbit_desktop.py"

rm -rf "$APP_DIR/www"
mkdir -p "$APP_DIR/www"
cp -r "$REPO_DIR/dist/"* "$APP_DIR/www/"
rm -f "$APP_DIR/www/sw.js" "$APP_DIR/www/workbox-"*.js

# Install icon (prefer high-res PNG if passed or already present, else SVG)
if [[ -f "${1:-}" ]]; then
  cp "$1" "$ICON_DIR/codeorbit.png"
  ICON_NAME="codeorbit"
elif [[ -f "$ICON_DIR/codeorbit.png" ]]; then
  ICON_NAME="codeorbit"
else
  mkdir -p "$HOME/.local/share/icons/hicolor/scalable/apps"
  cp "$REPO_DIR/public/favicon.svg" "$HOME/.local/share/icons/hicolor/scalable/apps/codeorbit.svg"
  ICON_NAME="codeorbit"
fi

cat > "$BIN_DIR/codeorbit" <<'SH'
#!/usr/bin/env bash
exec python3 "$HOME/.local/share/codeorbit/codeorbit_desktop.py" "$@"
SH
chmod +x "$BIN_DIR/codeorbit"

cat > "$APPS_DIR/codeorbit.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodeOrbit
GenericName=Code Vault
Comment=Offline-first personal code & subject vault synced with your phone
Exec=$BIN_DIR/codeorbit
Icon=$ICON_NAME
Terminal=false
Categories=Development;Utility;
StartupNotify=true
StartupWMClass=com.codeorbit.desktop
DESKTOP

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" >/dev/null 2>&1 || true
fi

echo "Installed CodeOrbit desktop app:"
echo "  Binary:  $BIN_DIR/codeorbit"
echo "  App dir: $APP_DIR"
echo "  Desktop: $APPS_DIR/codeorbit.desktop"
