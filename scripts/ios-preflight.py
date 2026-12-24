"""Validate public iOS configuration before creating a TestFlight archive."""
import pathlib
import plistlib
import re
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parent.parent
info = plistlib.loads((root / 'ios/App/App/Info.plist').read_bytes())
project = (root / 'ios/App/App.xcodeproj/project.pbxproj').read_text()
client = info.get('GIDClientID', '')
expected_scheme = '.'.join(reversed(client.split('.')))
schemes = [s for entry in info.get('CFBundleURLTypes', []) for s in entry.get('CFBundleURLSchemes', [])]
checks = {
    'Cliente Google de iOS configurado': bool(re.fullmatch(r'[a-z0-9-]+\.apps\.googleusercontent\.com', client)),
    'Retorno de Google a la app configurado': expected_scheme in schemes,
    'Cliente del servidor configurado': info.get('GIDServerClientID', '').endswith('.apps.googleusercontent.com'),
    'Identificador de Delipiña': 'PRODUCT_BUNDLE_IDENTIFIER = com.delipina.app;' in project,
    'Equipo Apple en Debug y Release': project.count('DEVELOPMENT_TEAM = FJD6DR78JV;') == 2,
    'Permisos de comprobantes y ubicación': all(info.get(k) for k in ['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSLocationWhenInUseUsageDescription']),
    'Configuración Firebase iOS presente': (root / 'ios/App/App/GoogleService-Info.plist').exists(),
    'Puente nativo incluido en el proyecto': 'DelipinaNativePlugin.swift in Sources' in project,
}
if '--signing' in sys.argv:
    result = subprocess.run(['security', 'find-identity', '-v', '-p', 'codesigning'], capture_output=True, text=True)
    match = re.search(r'(\d+) valid identities found', result.stdout)
    checks['Identidad de firma visible en el llavero'] = bool(match and int(match.group(1)) > 0)
for name, ok in checks.items():
    print(('OK' if ok else 'PENDIENTE') + ': ' + name)
sys.exit(0 if all(checks.values()) else 1)
