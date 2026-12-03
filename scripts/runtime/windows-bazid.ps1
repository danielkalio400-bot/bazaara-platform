# Starts only the configured identity service and its sign-in page. Retains all accounts and environment files.
Set-StrictMode -Version Latest
function Test-BazaaraTcp([string]$HostName, [int]$Port) {
    $client = [Net.Sockets.TcpClient]::new()
    try {
        $task = $client.ConnectAsync($HostName, $Port)
        if (!$task.Wait(1000)) { return $false }
        return $client.Connected
    } catch { return $false } finally { $client.Dispose() }
}
function Get-BazaaraBazIDPlan([string]$ProjectRoot, [string]$NodePath) {
    $text = @(& $NodePath (Join-Path $ProjectRoot 'scripts\runtime\bazid-local.mjs') 'plan' $ProjectRoot)
    if ($LASTEXITCODE -ne 0) { throw 'BazID configuration could not be read. Check the message above; no configuration was changed.' }
    return (($text -join "`n") | ConvertFrom-Json)
}
function Get-BazaaraBazIDStatus([string]$ProjectRoot, [string]$NodePath) {
    $text = @(& $NodePath (Join-Path $ProjectRoot 'scripts\runtime\bazid-local.mjs') 'probe' $ProjectRoot)
    if ($LASTEXITCODE -ne 0) { throw 'BazID connectivity check failed. Check the message above.' }
    return (($text -join "`n") | ConvertFrom-Json)
}
function Test-BazaaraIdentityOwner([string]$ProjectRoot, [int]$OwnerId) {
    $rootText = $ProjectRoot.Replace('\','/').TrimEnd('/').ToLowerInvariant()
    $probeId = $OwnerId
    for ($depth = 0; $depth -lt 7 -and $probeId -gt 0; $depth++) {
        $info = Get-CimInstance Win32_Process -Filter "ProcessId=$probeId" -ErrorAction SilentlyContinue
        if (!$info) { break }
        $command = ([string]$info.CommandLine).Replace('\','/').ToLowerInvariant()
        $identityEntry = ($command.Contains('/scripts/runtime/bazid-local.mjs') -and $command.Contains('start-api')) -or $command.Contains('/services/platform-api/src/server.ts') -or $command.Contains('/services/platform-api/dist/server.js')
        if ($command.Contains($rootText + '/') -and $identityEntry) { return $true }
        if ($info.ParentProcessId -eq $probeId) { break }
        $probeId = [int]$info.ParentProcessId
    }
    return $false
}
function Start-BazaaraBazID([string]$ProjectRoot, [string]$NodePath, [switch]$RebuildSignIn) {
    $plan = Get-BazaaraBazIDPlan $ProjectRoot $NodePath
    Write-Host ('Checking BazID: ' + $plan.origin) -ForegroundColor Cyan
    $status = Get-BazaaraBazIDStatus $ProjectRoot $NodePath
    if (!$plan.local) {
        if (!$status.ready) { throw ('The configured remote BazID service is unavailable. ' + $status.message + ' Its address was preserved.') }
        Write-Host 'Configured HTTPS BazID API is ready.' -ForegroundColor Cyan
        return
    }
    if (!$plan.database) { throw 'DATABASE_URL is missing from the project .env or terminal. Restore the existing database setting before retrying. No new database was selected.' }
    if (!(Test-BazaaraTcp $plan.database.host ([int]$plan.database.port))) {
        if (!$plan.database.compose) { throw 'The configured PostgreSQL database is unreachable. Start that existing database and retry. No database address was changed.' }
        $dockerCommand = Get-Command docker.exe -ErrorAction SilentlyContinue
        if (!$dockerCommand) { throw 'Start Docker Desktop, then rerun this repair to start the existing PostgreSQL service on port 15433.' }
        & $dockerCommand.Source info '--format' '{{.ServerVersion}}' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop is not ready. Start it and rerun this repair. Existing volumes were kept.' }
        $composeArgs = @('compose','--project-directory',$ProjectRoot,'-f',(Join-Path $ProjectRoot 'infrastructure/docker/docker-compose.yml'))
        if (Test-Path -LiteralPath (Join-Path $ProjectRoot 'infrastructure/docker/docker-compose.override.yml') -PathType Leaf) {
            $composeArgs += @('-f',(Join-Path $ProjectRoot 'infrastructure/docker/docker-compose.override.yml'))
        }
        Write-Host 'Starting the existing PostgreSQL service; its volume is retained.' -ForegroundColor Cyan
        & $dockerCommand.Source @composeArgs 'up' '-d' '--no-deps' 'postgres'
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL startup failed. See the Docker error above. No volume was deleted.' }
        $deadline = [DateTime]::UtcNow.AddSeconds(45)
        while (!(Test-BazaaraTcp $plan.database.host ([int]$plan.database.port))) {
            if ([DateTime]::UtcNow -ge $deadline) { throw 'The existing PostgreSQL service did not become ready on port 15433. Check Docker Desktop and retry.' }
            Start-Sleep -Milliseconds 300
        }
    }
    # LIMIT 0 queries verify identity tables/columns without reading private rows or altering the schema.
    & $NodePath (Join-Path $ProjectRoot 'scripts\runtime\bazid-local.mjs') 'check-schema' $ProjectRoot
    if ($LASTEXITCODE -ne 0) { throw 'BazID database check failed. Follow the specific message above. No reset, seed or migration was run.' }
    if (!$status.ready) {
        # Refuse unrelated listeners; stop only a verified unhealthy instance from this project.
        $owners = @(Get-BazaaraPortOwners $ProjectRoot ([int]$plan.port))
        foreach ($ownerId in $owners) {
            if (!(Test-BazaaraIdentityOwner $ProjectRoot ([int]$ownerId))) { throw 'The identity port belongs to another app. That app was not stopped; correct the configured port or stop its terminal before retrying.' }
        }
        if ($owners.Count -gt 0) { Stop-BazaaraPort $ProjectRoot ([int]$plan.port) }
        $stdout = Join-Path $ProjectRoot 'services\platform-api\bazid-start.stdout.log'
        $stderr = Join-Path $ProjectRoot 'services\platform-api\bazid-start.stderr.log'
        $entry = '"' + (Join-Path $ProjectRoot 'scripts\runtime\bazid-local.mjs') + '"'
        $quotedRoot = '"' + $ProjectRoot + '"'
        $process = Start-Process -FilePath $NodePath -ArgumentList @($entry,'start-api',$quotedRoot) -WorkingDirectory $ProjectRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
        $deadline = [DateTime]::UtcNow.AddSeconds(40)
        do {
            $process.Refresh()
            if ($process.HasExited) { throw ('BazID exited during startup. ' + (Get-BazaaraStartupDetails $stderr $stdout) + "`nLog: " + $stderr) }
            $status = Get-BazaaraBazIDStatus $ProjectRoot $NodePath
            if ($status.ready) { break }
            if ([DateTime]::UtcNow -ge $deadline) { throw ('BazID startup failed: ' + $status.message + ' ' + (Get-BazaaraStartupDetails $stderr $stdout) + "`nLog: " + $stderr) }
            Start-Sleep -Milliseconds 400
        } while ($true)
    }
    Write-Host 'BazID API and database are ready. Sign-in-required (401) is expected before you sign in.' -ForegroundColor Cyan
    $buildId = Join-Path $ProjectRoot 'apps\bazid-web\.next\BUILD_ID'
    if ($RebuildSignIn -or !(Test-Path -LiteralPath $buildId -PathType Leaf)) {
        Stop-BazaaraPort $ProjectRoot 3004
        & $NodePath (Join-Path $ProjectRoot 'scripts\build\build-connected-web.mjs') 'bazid-web'
        if ($LASTEXITCODE -ne 0) { throw 'BazID sign-in build failed. The compiler error above identifies the problem; accounts were retained.' }
    }
    Start-BazaaraWeb $ProjectRoot $NodePath 'bazid-web' 3004
}
