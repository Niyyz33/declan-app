#!/bin/bash
# Builds "C4P HQ.app" into ~/Applications. Only needed if main.swift changes: the screens themselves update online.
set -e
cd "$(dirname "$0")"
work="$(mktemp -d)"; app="$work/C4P HQ.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$work/icon.iconset"
swiftc -O main.swift -o "$app/Contents/MacOS/C4PHQ"
swiftc icon.swift -o "$work/icon"
"$work/icon" ../icons/hq-512.png "$work/1024.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$work/1024.png" --out "$work/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) "$work/1024.png" --out "$work/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$work/icon.iconset" -o "$app/Contents/Resources/icon.icns"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.cash4phones.hqmac</string>
  <key>CFBundleName</key><string>C4P HQ</string>
  <key>CFBundleDisplayName</key><string>C4P HQ</string>
  <key>CFBundleExecutable</key><string>C4PHQ</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
codesign --force --sign - "$app"
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/C4P HQ.app"
mv "$app" "$HOME/Applications/"
rm -rf "$work"
echo "Built $HOME/Applications/C4P HQ.app"
