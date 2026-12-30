#!/usr/bin/env bash
# App Store için İMZALI .ipa üretir (canlı site yapılandırmasıyla). Hiçbir şey yüklemez.
#   APPLE_TEAM_ID=XXXXXXXXXX bash scripts/build-ios.sh
# Gerekenler: Xcode, Xcode > Settings > Accounts'ta şirketin Apple hesabı.
# Çıktı: ios/App/build/export/*.ipa
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${APPLE_TEAM_ID:-}" =~ ^[A-Z0-9]{10}$ ]] || { echo "APPLE_TEAM_ID gerekli (Apple Developer > Membership, 10 karakter)"; exit 1; }
unset PG_BASE   # mağaza derlemesi her zaman canlı siteye bağlanır
npm test
npm run sync
grep -q '"proguzellik.com"' ios/App/App/capacitor.config.json || { echo "HATA: canlı site yapılandırması değil"; exit 1; }
out=ios/App/build
rm -rf "$out/App.xcarchive" "$out/export"
# Hesapta kayıtlı cihaz olmadığı için geliştirme profili üretilemez: arşiv imzasız alınır, yetkiler geçici (ad-hoc)
# imzayla eklenir, dağıtım imzası dışa aktarmada atılır.
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$out/App.xcarchive" \
  archive CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO
app="$out/App.xcarchive/Products/Applications/App.app"
for f in "$app"/Frameworks/*.framework; do
  if [[ -d "$f" ]]; then codesign -f -s - "$f"; fi
done
codesign -f -s - --entitlements ios/App/App/App.entitlements "$app"
cp ios/ExportOptions.plist "$out/ExportOptions.plist"
plutil -replace teamID -string "$APPLE_TEAM_ID" "$out/ExportOptions.plist"
xcodebuild -exportArchive -archivePath "$out/App.xcarchive" -exportPath "$out/export" \
  -exportOptionsPlist "$out/ExportOptions.plist" -allowProvisioningUpdates
# Denetim mağazaya gidecek .ipa üzerinde yapılır.
check="$(mktemp -d)"; trap 'rm -rf "$check"' EXIT
unzip -q "$out"/export/*.ipa -d "$check"
app="$check/Payload/App.app"
[[ -f "$app/PrivacyInfo.xcprivacy" ]] || { echo "HATA: gizlilik dosyası pakette yok"; exit 1; }
ent="$(codesign -d --entitlements - --xml "$app" 2>/dev/null)"
[[ "$ent" == *applinks:proguzellik.com* ]] || { echo "HATA: Associated Domains imzada yok"; exit 1; }
codesign --verify --strict --deep "$app"
echo "Hazır:"; ls "$PWD/$out/export/"*.ipa
