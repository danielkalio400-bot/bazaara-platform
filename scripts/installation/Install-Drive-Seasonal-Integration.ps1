[CmdletBinding(SupportsShouldProcess)]
param([string]$ProjectRoot,[string]$RecoverFrom)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$packageRoot=Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
function Find-BazaaraRoot {
    $candidate=(Get-Location).Path
    while($candidate){
        if(Test-Path -LiteralPath (Join-Path $candidate 'packages/drive-ui/src/Driver.tsx') -PathType Leaf){return $candidate}
        $parent=Split-Path -Parent $candidate
        if($parent -eq $candidate){break}
        $candidate=$parent
    }
    $candidates=@((Join-Path $env:USERPROFILE 'bazaara/bazaara-platform'),(Join-Path $env:USERPROFILE 'bazaara-platform'),(Join-Path $env:USERPROFILE 'source/repos/bazaara-platform'))
    $found=@($candidates|Where-Object {Test-Path -LiteralPath (Join-Path $_ 'packages/drive-ui/src/Driver.tsx') -PathType Leaf}|Select-Object -Unique)
    if($found.Count -ne 1){throw 'Project detection is ambiguous or unsuccessful. Supply -ProjectRoot with your existing Bazaara project folder.'}
    return $found[0]
}
if(-not $ProjectRoot){$ProjectRoot=Find-BazaaraRoot}
$ProjectRoot=(Resolve-Path -LiteralPath $ProjectRoot).Path
if($ProjectRoot -eq (Resolve-Path -LiteralPath $packageRoot).Path){throw 'Extract this update outside your existing project and point -ProjectRoot at that project.'}
if(-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'packages/drive-ui/src/Driver.tsx') -PathType Leaf)){throw 'This is not an existing Bazaara Platform checkout.'}
function Assert-RelativePath([string]$Relative){
    if($Relative -notmatch '^[A-Za-z0-9_./\[\]-]+$' -or $Relative.StartsWith('/') -or $Relative -match '(?:^|/)\.{1,2}(?:/|$)'){throw "Unsafe package path: $Relative"}
    if($Relative -notmatch '^(?:apps/(?:admin-web|operations-web|drive-web|drive-driver-web|drive-site-web|drive-rider-mobile|drive-driver-mobile|bazid-web)/|packages/(?:contracts|db|drive-ui|management-console)/|services/platform-api/src/|scripts/|verification/|requirements/|[^/]+\.(?:md|json|txt)$)'){throw "Unexpected package path: $Relative"}
    if($Relative -match '(?:^|/)(?:node_modules|\.git|\.next|\.env[^/]*|data|\.data)(?:/|$)'){throw "Runtime or private data cannot be installed: $Relative"}
    $candidate=Join-Path $ProjectRoot $Relative
    while($candidate -and $candidate -ne $ProjectRoot){
        if(Test-Path -LiteralPath $candidate){if((Get-Item -LiteralPath $candidate -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Review the linked path before installing: $Relative"}}
        $candidate=Split-Path -Parent $candidate
    }
}
function Hash-OrEmpty([string]$Path){if(Test-Path -LiteralPath $Path -PathType Leaf){return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash};return ''}
function Restore-Source([string]$Backup){
    $journal=Get-Content -Raw -LiteralPath (Join-Path $Backup 'recovery.json')|ConvertFrom-Json
    if($journal.project -ne $ProjectRoot){throw 'Recovery journal belongs to a different project.'}
    $restore=@(foreach($item in $journal.files){
        Assert-RelativePath $item.path
        $current=Hash-OrEmpty (Join-Path $ProjectRoot $item.path)
        if($current -eq $item.before){continue}
        if($current -ne $item.after){throw "Recovery refused because of later local changes: $($item.path)"}
        if($item.before -and (Hash-OrEmpty (Join-Path $Backup $item.path)) -ne $item.before){throw "Backup integrity check failed: $($item.path)"}
        $item
    })
    foreach($item in $restore){
        $target=Join-Path $ProjectRoot $item.path
        if($item.before){Copy-Item -LiteralPath (Join-Path $Backup $item.path) -Destination $target -Force}
        else{Remove-Item -LiteralPath $target -Force}
    }
    Write-Output 'Source recovery completed. Database records were not changed.'
}
if($RecoverFrom){if($PSCmdlet.ShouldProcess($ProjectRoot,'Restore source using the checked recovery journal')){Restore-Source $RecoverFrom};return}
$node=Get-Command node -ErrorAction Stop
Get-Command npm -ErrorAction Stop|Out-Null
$nodeMajor=& $node.Source -p 'process.versions.node.match(/^[0-9]+/)[0]'
if($LASTEXITCODE -ne 0 -or [int]$nodeMajor -lt 22){throw 'Node.js 22 or later and npm are required.'}
$manifest=Join-Path $packageRoot 'package-manifest.json'
if(-not (Test-Path -LiteralPath $manifest -PathType Leaf)){throw 'Extract the full update ZIP before installing.'}
Write-Output 'Bazaara Drive cumulative source installer v4'
$manifestDocument=ConvertFrom-Json -InputObject (Get-Content -Raw -LiteralPath $manifest)
if($manifestDocument.format -ne 'bazaara-drive-update-v2'){throw 'Use the manifest supplied with installer v2. Extract the new ZIP into a fresh folder.'}
# A named files property avoids the Windows PowerShell 5.1 top-level JSON array pipeline ambiguity.
# Explicitly flatten array containers without casting a collection of paths into one string.
$files=New-Object 'System.Collections.Generic.List[object]'
$manifestQueue=New-Object System.Collections.Queue
$manifestQueue.Enqueue($manifestDocument.files)
while($manifestQueue.Count -gt 0){
    $manifestEntry=$manifestQueue.Dequeue()
    if($manifestEntry -is [Array]){foreach($child in $manifestEntry){$manifestQueue.Enqueue($child)};continue}
    if($null -eq $manifestEntry -or $manifestEntry -isnot [pscustomobject]){throw 'Invalid manifest: expected file records.'}
    if($manifestEntry.path -isnot [string]){throw 'Invalid manifest: each file record must contain one string path.'}
    $files.Add($manifestEntry)
    if($files.Count -gt 10000){throw 'Unexpected manifest size.'}
}
if($files.Count -lt 1 -or $files.Count -ne [int]$manifestDocument.fileCount){throw 'Manifest file count does not match its records.'}
Write-Output ('Validated manifest structure: '+$files.Count+' individual file records.')
$pending=@();$conflicts=@();$seen=@{}
foreach($file in $files){
    if($null -eq $file -or $file -is [Array] -or $file.path -isnot [string]){throw 'Invalid package manifest: expected individual file records with a string path.'}
    $relative=[string]$file.path;Assert-RelativePath $relative
    if($seen.ContainsKey($relative)){throw "Duplicate package path: $relative"};$seen[$relative]=$true
    $source=Join-Path $packageRoot $relative;$target=Join-Path $ProjectRoot $relative
    if((Hash-OrEmpty $source) -ne $file.sha256){throw "Package integrity check failed: $relative"}
    if((Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $target -PathType Leaf)){throw "Expected a file: $relative"}
    $current=Hash-OrEmpty $target
    if($current -eq $file.sha256){continue}
    $accepted=@([string]$file.baselineSha256)
    if($file.PSObject.Properties['acceptedBaselineSha256']){
        foreach($priorHash in $file.acceptedBaselineSha256){
            if($priorHash -isnot [string] -or $priorHash -notmatch '^[A-Fa-f0-9]{64}$'){throw "Invalid accepted baseline hash: $relative"}
            $accepted+=$priorHash
        }
    }
    if($current -and $accepted -notcontains $current){$conflicts+=$relative}
    $pending+=@{path=$relative;before=$current;after=$file.sha256}
}
if(-not $pending.Count){Write-Output 'All update files already match. No files were changed.';return}
if($conflicts.Count){$conflicts|Write-Output;throw 'Unknown local changes conflict with this update. No files were changed. Preserve and merge these files before installing.'}
if(-not $PSCmdlet.ShouldProcess($ProjectRoot,"Back up and install $($pending.Count) source files")){return}
$backup=Join-Path $ProjectRoot ('.bazaara-backups/drive-seasonal-'+[DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')+'-'+[Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup -Force|Out-Null
foreach($item in $pending){
    if($item.before){
        $saved=Join-Path $backup $item.path
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $saved)|Out-Null
        Copy-Item -LiteralPath (Join-Path $ProjectRoot $item.path) -Destination $saved
        if((Hash-OrEmpty $saved) -ne $item.before){throw "Backup integrity check failed: $($item.path). No source was installed."}
    }
}
@{project=$ProjectRoot;createdAt=[DateTime]::UtcNow.ToString('o');files=$pending}|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $backup 'recovery.json') -Encoding UTF8
Write-Output "Backup and recovery journal: $backup"
try{
    foreach($item in $pending){
        $target=Join-Path $ProjectRoot $item.path
        # Refuse a concurrent edit that occurred after planning/backups.
        if((Hash-OrEmpty $target) -ne $item.before){throw "File changed during installation: $($item.path)"}
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target)|Out-Null
        $stage=$target+'.'+[Guid]::NewGuid().ToString('N')+'.tmp'
        try{
            Copy-Item -LiteralPath (Join-Path $packageRoot $item.path) -Destination $stage
            if((Hash-OrEmpty $stage) -ne $item.after){throw "Staged file integrity check failed: $($item.path)"}
            if($item.before){[IO.File]::Replace($stage,$target,[NullString]::Value)}else{[IO.File]::Move($stage,$target)}
        }finally{if(Test-Path -LiteralPath $stage -PathType Leaf){Remove-Item -LiteralPath $stage -Force}}
    }
}catch{
    $failure=$_
    try{Restore-Source $backup}catch{Write-Warning "Automatic recovery requires review: $_"}
    throw "Installation stopped. Preserve backup $backup. $failure"
}
Write-Output "Installed $($pending.Count) files. Source backup: $backup"
Write-Output 'Next: stop the API, then run scripts/maintenance/Repair-Bazaara-Drive-Setup.ps1 with -ApplyMigrations to create a checked database backup, regenerate Prisma and apply migrations. The source installer did not migrate a database, commit, push or deploy.'
