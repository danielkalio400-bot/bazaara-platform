[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$HelperPath,[Parameter(Mandatory=$true)][string]$FixtureRoot)
$ErrorActionPreference = 'Stop'
. $HelperPath
$script:checks=0
function Assert-Prisma($Condition,[string]$Message) {
    if (!$Condition) { throw $Message }
    $script:checks++
    Write-Host ('PASS ' + $Message)
}
function Reset-PrismaFixture {
    $script:processes=@{}
    $script:modules=@{}
    $script:stopped=[Collections.Generic.List[int]]::new()
    $script:changedProcess=0
}
function Add-PrismaFixture([int]$Number,[string]$Command,[string[]]$Modules=@(),[int]$ParentNumber=0,[string]$Name='node.exe') {
    $script:processes[$Number]=[pscustomobject]@{ProcessId=$Number;Name=$Name;CommandLine=$Command;ParentProcessId=$ParentNumber;CreationDate='2026-10-17T00:00:00Z'}
    $script:modules[$Number]=$Modules
}
# Substitute native Windows process inspection and termination only. File
# access/sharing and the actual unlock helper execute in PowerShell itself.
function Get-CimInstance([string]$ClassName,[string]$Filter) {
    if ($Filter -eq "Name='node.exe'") { return @($script:processes.Values) }
    $number=[int]($Filter -replace '^ProcessId=','')
    if (!$script:processes.ContainsKey($number)) { return $null }
    $info=$script:processes[$number]
    if ($script:changedProcess -eq $number) { return [pscustomobject]@{ProcessId=$number;Name=$info.Name;CreationDate='2026-10-17T00:01:00Z'} }
    return $info
}
function Get-BazaaraLoadedModules([int]$ProcessNumber) { return $script:modules[$ProcessNumber] }
function Stop-Process([int]$Id,[switch]$Force) { $script:stopped.Add($Id);$script:processes.Remove($Id) }

$engine=Join-Path $FixtureRoot 'node_modules/.prisma/client/query_engine-windows.dll.node'
[IO.Directory]::CreateDirectory((Split-Path -Parent $engine)) | Out-Null
[IO.File]::WriteAllText($engine,'Retain generated DLL bytes')
$envFile=Join-Path $FixtureRoot '.env'
$dbFile=Join-Path $FixtureRoot 'account.sqlite'
[IO.File]::WriteAllText($envFile,'DATABASE_URL=retain-existing-setting')
[IO.File]::WriteAllText($dbFile,'Retain account records')
$rootText=$FixtureRoot.Replace('\','/')
Reset-PrismaFixture
Add-PrismaFixture 101 ('node "'+$rootText+'/scripts/runtime/bazid-local.mjs" start-api')
Add-PrismaFixture 102 ('node "'+$rootText+'-other/services/platform-api/src/server.ts"') @($FixtureRoot+'-other/node_modules/.prisma/client/query_engine-windows.dll.node')
Add-PrismaFixture 103 'node other-project-service.js' @($engine)
Add-PrismaFixture 104 ('node "'+$rootText+'/scripts/unrelated-dev.mjs"')
Add-PrismaFixture 105 ('node "'+$rootText+'/services/platform-api/src/server.ts.extra"')
Add-PrismaFixture 106 'unrelated-editor' @($engine) 0 'editor.exe'
Stop-BazaaraPrismaConsumers $FixtureRoot
Assert-Prisma ($script:stopped.Contains(101)) 'Configured project BazID API is stopped even without loaded-module inspection'
Assert-Prisma ($script:stopped.Contains(103)) 'A Node process holding the exact project Prisma DLL is released'
Assert-Prisma ($script:stopped.Count -eq 2) 'Sibling projects, unrelated Node apps, near-match filenames and non-Node processes remain running'
Assert-Prisma (([IO.File]::ReadAllText($engine)) -eq 'Retain generated DLL bytes') 'Unlock does not delete or rewrite the generated engine'

Reset-PrismaFixture
Add-PrismaFixture 201 ('node "'+$rootText+'/node_modules/tsx/dist/cli.mjs" watch src/server.ts')
Add-PrismaFixture 202 'node src/server.ts' @($engine) 201
Stop-BazaaraPrismaConsumers $FixtureRoot
Assert-Prisma ($script:stopped.Count -eq 2 -and $script:stopped[0] -eq 201 -and $script:stopped[1] -eq 202) 'Verified project watcher stops before its engine-holding child'

Reset-PrismaFixture
Add-PrismaFixture 301 ('node "'+$rootText+'-other/node_modules/tsx/dist/cli.mjs" watch src/server.ts')
Add-PrismaFixture 302 'node src/server.ts' @($engine) 301
Stop-BazaaraPrismaConsumers $FixtureRoot
Assert-Prisma ($script:stopped.Count -eq 1 -and $script:stopped[0] -eq 302) 'A watcher from another project is not stopped'

Reset-PrismaFixture
Add-PrismaFixture 401 ('node "'+$rootText+'/services/platform-api/src/server.ts"')
$script:changedProcess=401
$rejected=$false
try { Stop-BazaaraPrismaConsumers $FixtureRoot } catch { $rejected=$_.Exception.Message -match 'process changed' }
Assert-Prisma ($rejected -and $script:stopped.Count -eq 0) 'PID reuse is rejected before termination'

Reset-PrismaFixture
Add-PrismaFixture 501 'unrelated-node-server'
$handle=[IO.File]::Open($engine,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try {
    Assert-Prisma (!(Test-BazaaraPrismaFileAccess @($engine))) 'An actual exclusive file handle blocks the writable-engine preflight'
    $timer=[Diagnostics.Stopwatch]::StartNew()
    $rejected=$false
    try { Stop-BazaaraPrismaConsumers $FixtureRoot 1 } catch { $rejected=$_.Exception.Message -match 'still locked or not writable' }
    $timer.Stop()
    Assert-Prisma ($rejected -and $script:stopped.Count -eq 0 -and $timer.Elapsed.TotalSeconds -lt 5) 'An unknown lock fails within its timeout without stopping unrelated apps'
} finally { $handle.Dispose() }
Stop-BazaaraPrismaConsumers $FixtureRoot
Assert-Prisma (Test-BazaaraPrismaFileAccess @($engine)) 'Client generation can proceed after the real file handle closes'

Reset-PrismaFixture
Remove-Item -LiteralPath $engine
Add-PrismaFixture 601 'unrelated-node-server'
Stop-BazaaraPrismaConsumers $FixtureRoot
Assert-Prisma ($script:stopped.Count -eq 0 -and !(Test-Path -LiteralPath $engine)) 'First-time generation needs no existing DLL and creates no replacement files'
Assert-Prisma (([IO.File]::ReadAllText($envFile)) -eq 'DATABASE_URL=retain-existing-setting') 'Existing database configuration remains unchanged'
Assert-Prisma (([IO.File]::ReadAllText($dbFile)) -eq 'Retain account records') 'Existing account data remains unchanged'
Write-Host ('PRISMA_UNLOCK_CHECKS=' + $script:checks)
