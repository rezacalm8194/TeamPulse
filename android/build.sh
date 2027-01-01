#!/usr/bin/env bash
# ساخت فایل نصب: ./build.sh staging|main <پوشه کلید> <پوشه خروجی>
# ابزارها در اوبونتو: apt install openjdk-21-jdk-headless aapt apksigner zipalign dalvik-exchange libandroid-23-java
set -euo pipefail
variant="$1"; key="$(realpath "$2")"; mkdir -p "$3"; out="$(realpath "$3")"
cd "$(dirname "$0")"
VERSION_CODE=3; VERSION_NAME=1.2
case "$variant" in
  staging) host=staging.teampulse.ir; id=ir.teampulse.app.staging; name='تیم‌پالس آزمایشی' ;;
  main) host=teampulse.ir; id=ir.teampulse.app; name='تیم‌پالس' ;;
  *) echo 'staging یا main' >&2; exit 1 ;;
esac
sdk=/usr/lib/android-sdk/platforms/android-23/android.jar
work="$(mktemp -d)" # پوشه موقت سیستم
mkdir -p "$work/gen" "$work/classes" "$work/res/values"
cat > "$work/res/values/strings.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<resources>
  <string name="app_name">$name</string>
  <string name="host" translatable="false">$host</string>
  <string name="asset_statements" translatable="false">[{\"relation\":[\"delegate_permission/common.handle_all_urls\"],\"target\":{\"namespace\":\"web\",\"site\":\"https://$host\"}}]</string>
</resources>
XML
aapt package -f -m --auto-add-overlay -J "$work/gen" -M AndroidManifest.xml -S res -S "$work/res" -I "$sdk" -F "$work/app.apk" \
  --rename-manifest-package "$id" --min-sdk-version 24 --target-sdk-version 34 --version-code $VERSION_CODE --version-name $VERSION_NAME
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$sdk" -d "$work/classes" "$work"/gen/ir/teampulse/app/R.java src/ir/teampulse/app/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$work/classes.dex" "$work/classes"
(cd "$work" && aapt add app.apk classes.dex >/dev/null)
zipalign -f -p 4 "$work/app.apk" "$work/aligned.apk"
KEY_PASS="$(sed -n 's/^storePassword=//p' "$key/key.properties")" apksigner sign --v4-signing-enabled false --ks "$key/teampulse-release.p12" \
  --ks-key-alias teampulse --ks-pass env:KEY_PASS --out "$out/TeamPulse-$variant-$VERSION_NAME.apk" "$work/aligned.apk"
echo "$out/TeamPulse-$variant-$VERSION_NAME.apk"
