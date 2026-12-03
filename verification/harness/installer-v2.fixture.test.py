from pathlib import Path
import tempfile,zipfile,shutil,json,subprocess,hashlib,os
root=Path(os.environ['BAZAARA_SOURCE_ROOT'])
work=Path(tempfile.mkdtemp(prefix='bazaara-installer-v2-'));pkg=work/'package';target=work/'project';pkg.mkdir();target.mkdir()
doc=json.loads((root/'package-manifest.json').read_text());rows=doc['files'];original=zipfile.ZipFile(os.environ['BAZAARA_BASELINE_ZIP'])
for info in original.infolist():
 if info.is_dir():continue
 rel=info.filename.replace('\\','/').removeprefix('bazaara-platform/');p=target/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(original.read(info))
for row in rows:
 p=pkg/row['path'];p.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(root/row['path'],p)
shutil.copyfile(root/'package-manifest.json',pkg/'package-manifest.json')
ps=os.environ.get('BAZAARA_PWSH','pwsh');installer=pkg/'scripts/Install-Drive-Seasonal-Integration.ps1';results=[]
def snapshot():
 return{p.relative_to(target).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in target.rglob('*') if p.is_file() and '.bazaara-backups' not in p.parts}
def run(name,args=(),expected=0,contains=None,cwd=None):
 p=subprocess.run([ps,'-NoProfile','-File',str(installer),*args],cwd=cwd or work,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
 (work/(name+'.log')).write_text(p.stdout)
 ok=(p.returncode==0) if expected==0 else p.returncode!=0
 if contains:ok=ok and contains in p.stdout
 results.append({'test':name,'passed':ok,'exitCode':p.returncode,'output':p.stdout});print(name,p.returncode,'PASS' if ok else 'FAIL',flush=True)
 if not ok:raise AssertionError(p.stdout)
 return p.stdout
arg=['-ProjectRoot',str(target)]
before=snapshot();run('dry-run',arg+['-WhatIf'],contains=str(len(rows))+' individual file records');assert snapshot()==before
run('automatic-project-detection',['-WhatIf'],contains=str(len(rows))+' individual file records',cwd=target);assert snapshot()==before
run('install',arg,contains='Installed '+str(len(rows))+' files')
for row in rows:assert hashlib.sha256((target/row['path']).read_bytes()).hexdigest().upper()==row['sha256']
run('already-current',arg,contains='All update files already match')
backup=next((target/'.bazaara-backups').iterdir())
run('rollback',arg+['-RecoverFrom',str(backup)],contains='Source recovery completed');assert snapshot()==before
# Inject a failure after three source replacements into a private fixture copy only.
installer_original=installer.read_bytes();manifest_original=(pkg/'package-manifest.json').read_bytes()
instrumented=installer_original.decode().replace('try{\n    foreach($item in $pending){','''$fixtureWriteCount=0
try{
    foreach($item in $pending){
        $fixtureWriteCount++
        if($fixtureWriteCount -eq 4){throw 'INJECTED FIXTURE FAILURE'}''')
assert instrumented!=installer_original.decode();installer.write_text(instrumented)
injected_manifest=json.loads(manifest_original)
for row in injected_manifest['files']:
 if row['path']=='scripts/Install-Drive-Seasonal-Integration.ps1':row['sha256']=hashlib.sha256(installer.read_bytes()).hexdigest().upper();row['bytes']=installer.stat().st_size
(pkg/'package-manifest.json').write_text(json.dumps(injected_manifest))
run('failure-rolls-back-applied-files',arg,expected=1,contains='INJECTED FIXTURE FAILURE');assert snapshot()==before
installer.write_bytes(installer_original);(pkg/'package-manifest.json').write_bytes(manifest_original)
file=target/'packages/drive-ui/src/Account.tsx';old=file.read_bytes();file.write_bytes(old+b'\n// unknown fixture change\n');conflicted=snapshot();run('unknown-local-conflict',arg,expected=1,contains='Unknown local changes');assert snapshot()==conflicted;file.write_bytes(old)
file=pkg/'packages/drive-ui/src/Account.tsx';old=file.read_bytes();file.write_bytes(old+b'\n// corrupt payload\n');run('corrupt-payload',arg,expected=1,contains='Package integrity check failed');assert snapshot()==before;file.write_bytes(old)
manifest=pkg/'package-manifest.json';old=manifest.read_bytes();broken=json.loads(old);broken['files'][0]['path']='../outside.txt';manifest.write_text(json.dumps(broken));run('path-traversal',arg,expected=1,contains='Unsafe package path');assert snapshot()==before;manifest.write_bytes(old)
broken=json.loads(old);broken['files'][0]['path']=['one','two'];manifest.write_text(json.dumps(broken));run('array-instead-of-path',arg,expected=1,contains='one string path');assert snapshot()==before;manifest.write_bytes(old)
# Exercise nested containers deliberately; normalized leaf count must stay 210.
broken=json.loads(old);broken['files']=[broken['files']];manifest.write_text(json.dumps(broken));run('nested-file-containers',arg+['-WhatIf'],contains=str(len(rows))+' individual file records');assert snapshot()==before;manifest.write_bytes(old)
# Simulate a process having stopped after one atomic replacement, using the real saved journal.
file=target/'packages/drive-ui/src/Account.tsx';shutil.copyfile(pkg/'packages/drive-ui/src/Account.tsx',file)
run('partial-install-recovery',arg+['-RecoverFrom',str(backup)],contains='Source recovery completed');assert snapshot()==before
shutil.copyfile(pkg/'packages/drive-ui/src/Account.tsx',file);file.write_bytes(file.read_bytes()+b'\n// later local edit\n');later=snapshot()
run('recovery-preserves-later-edits',arg+['-RecoverFrom',str(backup)],expected=1,contains='later local changes');assert snapshot()==later

# Upgrade an already-installed v2 fixture without allowing unknown edits.
prior_zip=os.environ.get('BAZAARA_PREVIOUS_UPDATE_ZIP')
if prior_zip:
 shutil.rmtree(target);target.mkdir()
 for archive,prefix in [(original,'bazaara-platform/'),(zipfile.ZipFile(prior_zip),'')]:
  for info in archive.infolist():
   if info.is_dir():continue
   rel=info.filename.replace('\\','/').removeprefix(prefix)
   if rel=='package-manifest.json':continue
   p=target/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(archive.read(info))
 previous_state=snapshot()
 run('upgrade-from-installed-v2',arg,contains='Installed ')
 for row in rows:assert hashlib.sha256((target/row['path']).read_bytes()).hexdigest().upper()==row['sha256']
 upgrade_backup=next((target/'.bazaara-backups').iterdir())
 run('rollback-upgrade-to-installed-v2',arg+['-RecoverFrom',str(upgrade_backup)],contains='Source recovery completed');assert snapshot()==previous_state

report={'runtime':'PowerShell 7.4.6 on Linux','windowsPowerShell51':'NOT_EXECUTED','fixtureRoot':str(work),'tests':results,'allPassed':True,'scope':'Source installation only; actual Windows execution and forced process termination remain unverified.'}
(root/'verification/reports').mkdir(parents=True,exist_ok=True);(root/'verification/reports/installer-v3-tests.json').write_text(json.dumps(report,indent=2));print('ALL PASSED',len(results),flush=True)
