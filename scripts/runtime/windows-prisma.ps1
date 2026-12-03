# Release only this project's Prisma consumers before npm/client generation.
# No database, generated DLL, environment, cache or user file is deleted.
Set-StrictMode -Version Latest

function Get-BazaaraPrismaEngineFiles([string]$ProjectRoot) {
    foreach ($relative in @('node_modules\.prisma\client\query_engine-windows.dll.node','node_modules\@prisma\engines\query_engine-windows.dll.node','packages\db\node_modules\.prisma\client\query_engine-windows.dll.node')) {
        $file = [IO.Path]::GetFullPath((Join-Path $ProjectRoot $relative))
        if (Test-Path -LiteralPath $file -PathType Leaf) { $file }
    }
}

function Get-BazaaraLoadedModules([int]$ProcessNumber) {
    try {
        $process = Get-Process -Id $ProcessNumber -ErrorAction Stop
        foreach ($module in $process.Modules) { [string]$module.FileName }
    } catch {
        # An inaccessible or exited process is never killed on an assumption.
        # The exclusive-file check below still refuses to continue if blocked.
    }
}

function Get-BazaaraPrismaConsumers([string]$ProjectRoot, [string[]]$EngineFiles) {
    $rootText = $ProjectRoot.Replace('\','/').TrimEnd('/').ToLowerInvariant()
    $identityEntry = '(?:^|\s|\x22|\x27)' + [regex]::Escape($rootText) + '/(?:scripts/runtime/bazid-local\.mjs(?:\x22|\x27)?\s+start-api|services/platform-api/(?:src/server\.ts|dist/server\.js)(?:\x22|\x27)?)(?=\s|$)'
    $engines = @($EngineFiles | ForEach-Object { $_.Replace('\','/').ToLowerInvariant() })
    $seen = @{}
    foreach ($info in @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction Stop)) {
        if ([string]$info.Name -notin @('node.exe','node')) { continue }
        $command = ([string]$info.CommandLine).Replace('\','/').ToLowerInvariant()
        $identity = $command -match $identityEntry
        $holdsEngine = $false
        if (!$identity -and $engines.Count -gt 0) {
            foreach ($modulePath in @(Get-BazaaraLoadedModules ([int]$info.ProcessId))) {
                if ($engines -contains $modulePath.Replace('\','/').ToLowerInvariant()) { $holdsEngine = $true; break }
            }
        }
        if (!$identity -and !$holdsEngine) { continue }
        # Stop a verified project watcher before its child so it cannot respawn
        # a process which immediately locks the shared DLL again.
        $parentNumber = [int]$info.ParentProcessId
        for ($depth=0; $depth -lt 5 -and $parentNumber -gt 0; $depth++) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$parentNumber" -ErrorAction SilentlyContinue
            if (!$parent -or [string]$parent.Name -notin @('node.exe','node')) { break }
            $parentCommand = ([string]$parent.CommandLine).Replace('\','/').ToLowerInvariant()
            $watcher = $parentCommand.Contains($rootText + '/') -and $parentCommand -match '/node_modules/(?:tsx|nodemon)/' -and $parentCommand -match '(?:^|\s)(?:watch|--watch)(?:\s|$)'
            if (!$watcher) { break }
            if (!$seen.ContainsKey([int]$parent.ProcessId)) { $seen[[int]$parent.ProcessId]=$true; $parent }
            if ($parent.ParentProcessId -eq $parentNumber) { break }
            $parentNumber = [int]$parent.ParentProcessId
        }
        if (!$seen.ContainsKey([int]$info.ProcessId)) { $seen[[int]$info.ProcessId]=$true; $info }
    }
}

function Test-BazaaraPrismaFileAccess([string[]]$EngineFiles) {
    foreach ($file in $EngineFiles) {
        $stream = $null
        try {
            $stream = [IO.File]::Open($file,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
        } catch { return $false }
        finally { if ($stream) { $stream.Dispose() } }
    }
    return $true
}

function Stop-BazaaraPrismaConsumers([string]$ProjectRoot, [int]$TimeoutSeconds=10) {
    if ($TimeoutSeconds -lt 1 -or $TimeoutSeconds -gt 30) { throw 'Invalid Prisma unlock timeout.' }
    $engines = @(Get-BazaaraPrismaEngineFiles $ProjectRoot)
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    do {
        $consumers = @(Get-BazaaraPrismaConsumers $ProjectRoot $engines)
        foreach ($consumer in $consumers) {
            $processNumber = [int]$consumer.ProcessId
            $current = Get-CimInstance Win32_Process -Filter "ProcessId=$processNumber" -ErrorAction SilentlyContinue
            if (!$current) { continue }
            if ($current.CreationDate -ne $consumer.CreationDate) { throw 'A process changed during Prisma unlock. Retry after closing the project service terminal.' }
            Write-Host ('Stopping this project''s Prisma consumer (PID ' + $processNumber + ').') -ForegroundColor Cyan
            Stop-Process -Id $processNumber -Force -ErrorAction Stop
        }
        if ($consumers.Count -eq 0 -and (Test-BazaaraPrismaFileAccess $engines)) {
            Write-Host 'Prisma client files are available for generation.' -ForegroundColor Cyan
            return
        }
        if ([DateTime]::UtcNow -ge $deadline) { break }
        Start-Sleep -Milliseconds 250
    } while ($true)
    throw 'The Prisma Windows engine is still locked or not writable. Close the remaining Bazaara service terminals and retry. If no service is running, check Windows file permissions or a temporary security-software lock. No database or generated client was deleted.'
}
