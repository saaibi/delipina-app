#!/bin/bash
set -euo pipefail
umask 077
tmp="${RUNNER_TEMP:?}"
keychain="$tmp/delipina.keychain-db"
password=$(openssl rand -hex 24)
cleanup() {
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -f "$tmp/signing.p12" "$tmp/AuthKey_${APPLE_KEY_ID}.p8" "$tmp/signing.pem"
}
trap cleanup EXIT
export API_PRIVATE_KEYS_DIR="$tmp"
printf '%s' "$APPLE_API_KEY" > "$tmp/AuthKey_${APPLE_KEY_ID}.p8"
printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$tmp/signing.p12"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 7200 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$tmp/signing.p12" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security -k "$keychain"
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
security find-certificate -c 'Apple Distribution' -p "$keychain" > "$tmp/signing.pem"
mkdir -p "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
node scripts/release/profiles.mjs
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD
python3 - <<'PY'
from pathlib import Path
import plistlib,os,re
info=Path('ios/App/App/Info.plist')
settings=plistlib.loads(info.read_bytes())
# Mantener la declaración de cifrado de las compilaciones existentes de Delipiña.
settings['ITSAppUsesNonExemptEncryption']=False
info.write_bytes(plistlib.dumps(settings))
p=Path('ios/App/App.xcodeproj/project.pbxproj');s=p.read_text();name=(Path(os.environ['RUNNER_TEMP'])/'App.profile').read_text().strip()
assert s.count('PRODUCT_BUNDLE_IDENTIFIER = com.delipina.app;')==2
s=s.replace('CODE_SIGN_STYLE = Automatic;',f'CODE_SIGN_STYLE = Manual; CODE_SIGN_IDENTITY = "Apple Distribution"; PROVISIONING_PROFILE_SPECIFIER = "{name}";')
assert s.count('PROVISIONING_PROFILE_SPECIFIER =')==2
p.write_text(s)
options=dict(method='app-store-connect',destination='upload',signingStyle='manual',teamID='FJD6DR78JV',signingCertificate='Apple Distribution',provisioningProfiles={'com.delipina.app':name},manageAppVersionAndBuildNumber=False,uploadSymbols=True)
(Path(os.environ['RUNNER_TEMP'])/'Export.plist').write_bytes(plistlib.dumps(options))
PY
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$tmp/Delipina.xcarchive" \
  CURRENT_PROJECT_VERSION="$BUILD_CODE" MARKETING_VERSION="$VERSION" archive
xcodebuild -exportArchive -archivePath "$tmp/Delipina.xcarchive" -exportOptionsPlist "$tmp/Export.plist" \
  -exportPath "$tmp/export" -authenticationKeyPath "$tmp/AuthKey_${APPLE_KEY_ID}.p8" \
  -authenticationKeyID "$APPLE_KEY_ID" -authenticationKeyIssuerID "$APPLE_ISSUER_ID"
