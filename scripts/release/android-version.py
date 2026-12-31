import json,os,pathlib,re
root=pathlib.Path(__file__).resolve().parents[2]
code=int(os.environ['BUILD_CODE']);version=os.environ['VERSION']
assert 26 < code < 2100000000 and re.fullmatch(r'\d+\.\d+\.\d+',version)
services=json.loads((root/'android/app/google-services.json').read_text())
assert services['project_info']['project_id']=='delipina-app-2026'
assert any(c['client_info']['android_client_info']['package_name']=='com.delipina.app' for c in services['client'])
p=root/'android/app/build.gradle';text=p.read_text()
text,n=re.subn(r'versionCode \d+',f'versionCode {code}',text);assert n==1
text,n=re.subn(r'versionName "[^"\n]+"',f'versionName "{version}"',text);assert n==1
p.write_text(text)
