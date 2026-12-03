from pathlib import Path
import tempfile,subprocess,json,os
root=Path(os.environ['BAZAARA_SOURCE_ROOT']).resolve();ps=os.environ.get('BAZAARA_PWSH','pwsh');work=Path(tempfile.mkdtemp(prefix='drive-setup-fixtures-')).resolve();project=work/'project';project.mkdir()
for rel in ['package.json','.env','packages/db/prisma/schema.prisma','infrastructure/database/db-command.mjs','scripts/validation/drive-setup-check.mjs']:
 p=project/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('fixture')
results=[]
for case,flags,expected in [('check-only','',0),('backup-and-deploy','-ApplyMigrations',0),('backup-failure','-ApplyMigrations -StartApi',1),('deploy-failure','-ApplyMigrations -StartApi',1),('missing-tables','-StartApi',1),('ambiguous-container','-ApplyMigrations',1)]:
 log=work/(case+'.json');script=work/(case+'.ps1')
 script.write_text('''$ErrorActionPreference='Stop'
$global:BazaaraFixtureCalls=New-Object 'System.Collections.Generic.List[string]'
function global:node {
 param([Parameter(ValueFromRemainingArguments=$true)][object[]]$Arguments)
 $global:LASTEXITCODE=0
 $global:BazaaraFixtureCalls.Add('node '+($Arguments -join ' '))
 if($Arguments[-1] -eq 'target'){Write-Output '{"host":"localhost","port":"15433","database":"bazaara"}';return}
 if(($Arguments[-1] -eq 'deploy' -and $env:BAZAARA_FIXTURE_CASE -eq 'deploy-failure') -or ($Arguments[-1] -eq 'tables' -and $env:BAZAARA_FIXTURE_CASE -eq 'missing-tables')){$global:LASTEXITCODE=1;return}
 Write-Output 'fixture success'
}
function global:docker {
 param([Parameter(ValueFromRemainingArguments=$true)][object[]]$Arguments)
 $global:LASTEXITCODE=0
 $global:BazaaraFixtureCalls.Add('docker '+($Arguments -join ' '))
 if($Arguments[0] -eq 'ps'){
  Write-Output '{"Names":"bazaara-postgres","Ports":"127.0.0.1:15433->5432/tcp"}'
  if($env:BAZAARA_FIXTURE_CASE -eq 'ambiguous-container'){Write-Output '{"Names":"another","Ports":"0.0.0.0:15433->5432/tcp"}'}
  return
 }
 if($Arguments -contains 'printenv'){Write-Output 'postgres';return}
 if($Arguments -contains 'pg_dump' -and $env:BAZAARA_FIXTURE_CASE -eq 'backup-failure'){$global:LASTEXITCODE=1;return}
 if($Arguments[0] -eq 'cp'){[IO.File]::WriteAllText([string]$Arguments[-1],'fixture archive');return}
}
$exitCode=0
try{& 'INSTALLER' -ProjectRoot 'PROJECT' FLAGS}catch{$exitCode=1;Write-Host $_}
@($global:BazaaraFixtureCalls)|ConvertTo-Json|Set-Content -LiteralPath 'LOG'
exit $exitCode
'''.replace('INSTALLER',str(root/'scripts/maintenance/Repair-Bazaara-Drive-Setup.ps1')).replace('PROJECT',str(project)).replace('FLAGS',flags).replace('LOG',str(log)))
 r=subprocess.run([str(ps),'-NoProfile','-File',str(script)],text=True,capture_output=True,env={**os.environ,'BAZAARA_FIXTURE_CASE':case})
 calls=json.loads(log.read_text(encoding='utf-8-sig'));assert (r.returncode==0)==(expected==0),(case,r.stdout,r.stderr)
 if case=='check-only':assert not any(x.startswith('docker ') for x in calls)
 if case=='backup-and-deploy':assert next(i for i,x in enumerate(calls) if 'pg_dump' in x)<next(i for i,x in enumerate(calls) if x.endswith(' deploy'))
 if case in ['backup-failure','ambiguous-container']:assert not any(x.endswith(' deploy') for x in calls)
 if expected:assert not any('server.ts' in x for x in calls)
 results.append({'test':case,'passed':True,'exitCode':r.returncode,'calls':calls});print(case,'PASS')
report={'runtime':'PowerShell 7.4.6/Linux','dockerAndNode':'mocked for wrapper sequencing; actual Node/Prisma checked separately','windowsPowerShell51':'NOT_EXECUTED','databaseBackupRestore':'NOT_EXECUTED','tests':results}
(root/'verification/setup-wrapper-tests.json').write_text(json.dumps(report,indent=2))
