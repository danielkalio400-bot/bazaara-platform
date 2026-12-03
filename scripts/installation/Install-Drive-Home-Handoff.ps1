[CmdletBinding(SupportsShouldProcess)]
param(
    [string]$ProjectRoot,
    [switch]$ReplaceReviewedFiles,
    [string]$RecoverFrom
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$packageRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
if (-not $ProjectRoot) {
    $candidate = (Get-Location).Path
    while ($candidate -and -not (Test-Path -LiteralPath (Join-Path $candidate 'packages/drive-ui/src/Driver.tsx'))) {
        $candidate = Split-Path -Parent $candidate
    }
    if ($candidate) { $ProjectRoot = $candidate }
    else { $ProjectRoot = Join-Path $env:USERPROFILE 'bazaara/bazaara-platform' }
}
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$packageManifest = Join-Path $packageRoot 'package-manifest.json'
if (-not (Test-Path -LiteralPath $packageManifest)) { throw 'Extract the implementation ZIP before running this installer.' }
if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'packages/drive-ui/src/Driver.tsx'))) { throw 'Choose an existing Bazaara Platform repository.' }
$node = Get-Command node -ErrorAction Stop
$nodeMajor = & $node.Source -p "process.versions.node.split('.')[0]"
if ($LASTEXITCODE -ne 0 -or [int]$nodeMajor -lt 22) { throw 'Node.js 22 or later is required.' }
$allowed = '^(?:packages/drive-ui/src/(?:[A-Za-z]+\.tsx|seasonal\.css|seasonal-subscription\.ts)|packages/contracts/src/(?:index|drive-seasonal)\.ts|packages/db/prisma/(?:schema\.prisma|migrations/20261114120000_drive_seasonal_schedule/migration\.sql)|services/platform-api/src/drive/(?:routes|seasonal-routes|seasonal-calendar\.test)\.ts|apps/operations-web/(?:app/drive/(?:page|SeasonalSchedules)\.tsx|lib/specialist-gateway\.ts)|apps/drive-site-web/(?:app/(?:page\.tsx|brand-theme\.css|api/seasonal/route\.ts)|components/PublishedSeasonal\.tsx)|scripts/drive-seasonal\.integration\.test\.mjs|REQUIREMENTS_TRACEABILITY\.md)$'

function Restore-DriveFiles([string]$BackupPath) {
    $journal = Get-Content -Raw -LiteralPath (Join-Path $BackupPath 'recovery.json') | ConvertFrom-Json
    if ($journal.project -ne $ProjectRoot) { throw 'Recovery journal belongs to a different checkout.' }
    $restore = @(foreach ($entry in $journal.files) {
        if ($entry.path -notmatch $allowed) { throw "Unexpected recovery path $($entry.path)" }
        $target = Join-Path $ProjectRoot $entry.path
        $currentHash = if (Test-Path -LiteralPath $target -PathType Leaf) { (Get-FileHash -LiteralPath $target).Hash } else { '' }
        if ($currentHash -eq $entry.before) { continue }
        if ($currentHash -ne $entry.after) { throw "Review local changes before recovery: $($entry.path)" }
        if ($entry.before) {
            $saved = Join-Path $BackupPath $entry.path
            if ((Get-FileHash -LiteralPath $saved).Hash -ne $entry.before) { throw "Backup integrity check failed for $($entry.path)" }
        }
        $entry
    })
    foreach ($entry in $restore) {
        $target = Join-Path $ProjectRoot $entry.path
        if ($entry.before) {
            Copy-Item -LiteralPath (Join-Path $BackupPath $entry.path) -Destination $target -Force
        } else { Remove-Item -LiteralPath $target }
    }
}
if ($RecoverFrom) {
    if ($PSCmdlet.ShouldProcess($ProjectRoot, 'Recover Drive source files from backup')) { Restore-DriveFiles $RecoverFrom }
    return
}
$files = Get-Content -Raw -LiteralPath $packageManifest | ConvertFrom-Json
$pending = @()
$overlap = @()
foreach ($file in $files) {
    $relative = [string]$file.path
    if ($relative -notmatch $allowed) { throw "Unexpected package path $relative" }
    $source = Join-Path $packageRoot $relative
    $target = Join-Path $ProjectRoot $relative
    if ((Test-Path -LiteralPath $target) -and -not (Test-Path -LiteralPath $target -PathType Leaf)) {
        throw "Expected a file at $relative. No files were changed."
    }
    if ((Get-FileHash -LiteralPath $source).Hash -ne $file.sha256) { throw "Package integrity check failed for $relative" }
    if (Test-Path -LiteralPath $target) {
        if ((Get-FileHash -LiteralPath $target).Hash -eq $file.sha256) { continue }
        $overlap += $relative
    }
    $pending += $relative
}
if (-not $pending) { Write-Output 'All package files already match.'; return }
if ($overlap) {
    Write-Output 'Files differ from the package. Review the differences before replacement.'
    $overlap | Write-Output
    if (-not $ReplaceReviewedFiles) { throw 'No files were changed. After review, rerun with -ReplaceReviewedFiles to replace and back up the listed files.' }
}
if (-not $PSCmdlet.ShouldProcess($ProjectRoot, "Apply $($pending.Count) Drive handoff files")) { return }
$backup = Join-Path $env:TEMP ('bazaara-drive-backup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $backup | Out-Null
foreach ($relative in $overlap) {
    $saved = Join-Path $backup $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $saved) | Out-Null
    Copy-Item -LiteralPath (Join-Path $ProjectRoot $relative) -Destination $saved
}
$overlap | Set-Content -LiteralPath (Join-Path $backup 'existing-files.txt')
$pending | Where-Object { $overlap -notcontains $_ } | Set-Content -LiteralPath (Join-Path $backup 'new-files.txt')
$journal = @{project=$ProjectRoot;files=@(foreach ($file in $files) {
    if ($pending -notcontains $file.path) { continue }
    $before = if ($overlap -contains $file.path) { (Get-FileHash -LiteralPath (Join-Path $backup $file.path)).Hash } else { '' }
    @{path=$file.path;before=$before;after=$file.sha256}
})}
$journal | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backup 'recovery.json') -Encoding UTF8
Write-Output "Recovery journal is in $backup."
try {
    foreach ($relative in $pending) {
        $target = Join-Path $ProjectRoot $relative
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
        $staged = $target + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
        try {
            Copy-Item -LiteralPath (Join-Path $packageRoot $relative) -Destination $staged
            if (Test-Path -LiteralPath $target -PathType Leaf) { [IO.File]::Replace($staged, $target, [NullString]::Value) }
            else { [IO.File]::Move($staged, $target) }
        } finally {
            if (Test-Path -LiteralPath $staged -PathType Leaf) { Remove-Item -LiteralPath $staged }
        }
    }
} catch {
    $failure = $_
    Restore-DriveFiles $backup
    throw "Installation failed. Restore copies are in $backup. $failure"
}
Write-Output "Installed $($pending.Count) files. Backups are in $backup."
