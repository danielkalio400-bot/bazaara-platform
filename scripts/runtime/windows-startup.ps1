Set-StrictMode -Version Latest

function Test-BazaaraHttp([string]$Uri, [string]$Pattern) {
    $response = $null
    $reader = $null
    try {
        $request = [Net.HttpWebRequest]::Create($Uri)
        $request.Proxy = $null
        $request.Timeout = 2000
        $request.ReadWriteTimeout = 2000
        $request.AllowAutoRedirect = $false
        $response = $request.GetResponse()
        $reader = [IO.StreamReader]::new($response.GetResponseStream())
        $content = $reader.ReadToEnd()
        return ([int]$response.StatusCode -eq 200 -and $content -match $Pattern)
    } catch { return $false }
    finally {
        if ($reader) { $reader.Dispose() }
        if ($response) { $response.Dispose() }
    }
}

function Get-BazaaraStartupDetails([string]$ErrorLog, [string]$OutputLog) {
    $lines = @()
    foreach ($file in @($ErrorLog, $OutputLog)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) {
            $lines += @(Get-Content -LiteralPath $file -Encoding UTF8 -Tail 18 -ErrorAction SilentlyContinue)
        }
    }
    $text = ($lines -join "`n")
    $text = $text -replace '(?i)(Bearer\s+)[A-Za-z0-9._~-]+', '$1[redacted]'
    $text = $text -replace '(?im)((?:SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE_KEY)\s*[=:]\s*)\S+', '$1[redacted]'
    if ($text.Length -gt 7000) { $text = $text.Substring($text.Length - 7000) }
    return $text
}

function Test-BazaaraProcessOwner([int]$OwnerId, [string]$ProjectRoot, [int]$Port) {
    $rootText = $ProjectRoot.Replace('\','/').TrimEnd('/').ToLowerInvariant()
    $probeId = $OwnerId
    for ($depth = 0; $depth -lt 7 -and $probeId -gt 0; $depth++) {
        $info = Get-CimInstance Win32_Process -Filter "ProcessId=$probeId" -ErrorAction SilentlyContinue
        if (!$info) { break }
        $command = ([string]$info.CommandLine).Replace('\','/').ToLowerInvariant()
        if ($command.Contains($rootText + '/')) {
            if ($command.Contains('/scripts/runtime/bchat-local.mjs') -and $command.Contains('start-api')) { return $true }
            if ($command.Contains('/services/bchat-api/src/server.mjs')) { return $true }
            if ($command.Contains('/scripts/runtime/bazid-local.mjs') -and $command.Contains('start-api')) { return $true }
            if ($Port -eq 4000 -and ($command.Contains('/services/platform-api/src/server.ts') -or $command.Contains('/services/platform-api/dist/server.js'))) { return $true }
            if ($Port -eq 4072 -and ($command.Contains('/services/booking-api/src/server.mjs') -or ($command.Contains('/scripts/runtime/start-local-api.mjs') -and $command.Contains('booking-api')))) { return $true }
            if ($Port -eq 4056 -and ($command.Contains('/services/auto-api/src/server.mjs') -or ($command.Contains('/scripts/runtime/start-local-api.mjs') -and $command.Contains('auto-api')))) { return $true }
            if ($Port -eq 4038 -and ($command.Contains('/services/bmap-api/src/server.mjs') -or ($command.Contains('/scripts/runtime/start-local-api.mjs') -and $command.Contains('bmap-api')))) { return $true }
            if ($command.Contains('/next/') -and $command -match ('(?:^|\s)(?:-p|--port)(?:=|\s+)"?' + $Port + '"?(?:\s|$)')) { return $true }
        }
        if ($info.ParentProcessId -eq $probeId) { break }
        $probeId = [int]$info.ParentProcessId
    }
    return $false
}

function Get-BazaaraPortOwners([string]$ProjectRoot, [int]$Port) {
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue)
    $owners = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
    foreach ($ownerId in $owners) {
        if (!(Test-BazaaraProcessOwner ([int]$ownerId) $ProjectRoot $Port)) {
            throw "Port $Port is occupied by a process that cannot be identified as this Bazaara project. Stop that app's terminal before retrying. No unrelated process was stopped."
        }
    }
    return $owners
}

function Stop-BazaaraPort([string]$ProjectRoot, [int]$Port) {
    foreach ($ownerId in @(Get-BazaaraPortOwners $ProjectRoot $Port)) {
        Stop-Process -Id ([int]$ownerId) -Force -ErrorAction Stop
    }
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    while (@(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue).Count -gt 0) {
        if ([DateTime]::UtcNow -gt $deadline) { throw "Port $Port is still occupied. Stop its Bazaara terminal before retrying." }
        Start-Sleep -Milliseconds 200
    }
}

function Stop-BazaaraAPIInstances([string]$ProjectRoot, [string]$Service) {
    if ($Service -notin @('booking-api','auto-api','bmap-api')) { throw 'Unsupported API.' }
    $rootText = $ProjectRoot.Replace('\','/').TrimEnd('/').ToLowerInvariant()
    foreach ($info in @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue)) {
        $command = ([string]$info.CommandLine).Replace('\','/').ToLowerInvariant()
        if (!$command.Contains($rootText + '/')) { continue }
        $direct = $command.Contains('/services/' + $Service + '/src/server.mjs')
        $local = $command.Contains('/scripts/runtime/start-local-api.mjs') -and $command.Contains($Service)
        if ($direct -or $local) { Stop-Process -Id ([int]$info.ProcessId) -Force -ErrorAction Stop }
    }
}

function Get-BazaaraLaunchProbe([string]$App, [int]$Port) {
    if ($Port -lt 1 -or $Port -gt 65535) { throw 'Invalid local app port.' }
    $hostName = 'localhost'
    $requestPath = '/'
    $pattern = switch ($App) {
        'bazid-web' { $requestPath = '/bazid/sign-in'; '<title>[^<]*BazID\b[^<]*</title>'; break }
        'auto-web' { '<title>[^<]*Auto\b[^<]*</title>'; break }
        'booking-web' { '<title>[^<]*Booking\b[^<]*</title>'; break }
        'baztune-web' { '<title>[^<]*BTune\b[^<]*</title>'; break }
        'bchat-web' { '<title>[^<]*BChat\b[^<]*</title>'; break }
        'weather-web' { '<title>Weather\b[^<]*Bazaara</title>'; break }
        'workspace-web' { '<title>BAZAARA Workspace\b'; break }
        'bmap-web' { '<title>[^<]*BMap\b[^<]*</title>'; break }
        'bmap-api' { $hostName = '127.0.0.1'; $requestPath = '/health/live'; '"service"\s*:\s*"bmap-api"'; break }
        { $_ -in @('auto-api','booking-api') } { $hostName = '127.0.0.1'; $requestPath = '/health'; '"ok"\s*:\s*true'; break }
        default { throw 'Unsupported local startup app.' }
    }
    # BazID's root intentionally redirects. Probe its real sign-in page without
    # following redirects, and share this target between reuse and startup waits.
    return [pscustomobject]@{ Uri=('http://' + $hostName + ':' + $Port + $requestPath); Pattern=$pattern }
}

function Wait-BazaaraLaunch($Launch) {
    $probe = Get-BazaaraLaunchProbe $Launch.App ([int]$Launch.Port)
    $uri = $probe.Uri
    $deadline = [DateTime]::UtcNow.AddSeconds(40)
    while ([DateTime]::UtcNow -lt $deadline) {
        $Launch.Process.Refresh()
        if ($Launch.Process.HasExited) {
            $details = Get-BazaaraStartupDetails $Launch.ErrorLog $Launch.OutputLog
            throw ($Launch.App + ' exited before startup. ' + $details + "`nLog: " + $Launch.ErrorLog)
        }
        if (Test-BazaaraHttp $uri $probe.Pattern) { Write-Host ($Launch.App + ' ready: ' + $uri) -ForegroundColor Cyan; return }
        Start-Sleep -Milliseconds 300
    }
    $details = Get-BazaaraStartupDetails $Launch.ErrorLog $Launch.OutputLog
    throw ($Launch.App + ' did not answer ' + $uri + '. ' + $details + "`nLog: " + $Launch.ErrorLog)
}

function Start-BazaaraAPI([string]$ProjectRoot, [string]$NodePath, [string]$Service, [int]$Port) {
    $expectedPort = if ($Service -eq 'booking-api') { 4072 } elseif ($Service -eq 'auto-api') { 4056 } elseif ($Service -eq 'bmap-api') { 4038 } else { throw 'Unsupported API.' }
    if ($Port -ne $expectedPort) { throw 'The local API port does not match its app.' }
    $owners = @(Get-BazaaraPortOwners $ProjectRoot $Port)
    $probe = Get-BazaaraLaunchProbe $Service $Port
    if ($owners.Count -gt 0 -and (Test-BazaaraHttp $probe.Uri $probe.Pattern)) {
        Write-Host ($Service + ' is already ready on 127.0.0.1:' + $Port) -ForegroundColor Cyan
        return
    }
    # Also stop a verified old instance that inherited the wrong port.
    Stop-BazaaraAPIInstances $ProjectRoot $Service
    $deadline = [DateTime]::UtcNow.AddSeconds(8)
    while (@(Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue).Count -gt 0) {
        if ([DateTime]::UtcNow -gt $deadline) { throw "Port $Port did not close after stopping its verified API." }
        Start-Sleep -Milliseconds 200
    }
    $serviceRoot = Join-Path $ProjectRoot ('services\' + $Service)
    $stdout = Join-Path $serviceRoot 'bazaara-start.stdout.log'
    $stderr = Join-Path $serviceRoot 'bazaara-start.stderr.log'
    $entry = '"' + (Join-Path $ProjectRoot 'scripts\runtime\start-local-api.mjs') + '"'
    $process = Start-Process -FilePath $NodePath -ArgumentList @($entry,$Service) -WorkingDirectory $serviceRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    Wait-BazaaraLaunch ([pscustomobject]@{ App=$Service; Port=$Port; Process=$process; ErrorLog=$stderr; OutputLog=$stdout })
}

function Start-BazaaraWeb([string]$ProjectRoot, [string]$NodePath, [string]$App, [int]$Port) {
    if ($App -notin @('auto-web','booking-web','bazid-web','baztune-web','bchat-web','weather-web','workspace-web','bmap-web')) { throw 'Unsupported repair app.' }
    $probe = Get-BazaaraLaunchProbe $App $Port
    $owners = @(Get-BazaaraPortOwners $ProjectRoot $Port)
    if ($owners.Count -gt 0 -and (Test-BazaaraHttp $probe.Uri $probe.Pattern)) {
        Write-Host ($App + ' is already ready on port ' + $Port) -ForegroundColor Cyan
        return
    }
    if ($owners.Count -gt 0) { Stop-BazaaraPort $ProjectRoot $Port }
    $appRoot = Join-Path $ProjectRoot ('apps\' + $App)
    $stdout = Join-Path $appRoot '.next\bazaara-start.stdout.log'
    $stderr = Join-Path $appRoot '.next\bazaara-start.stderr.log'
    $cli = '"' + (Join-Path $ProjectRoot 'node_modules\next\dist\bin\next') + '"'
    $process = Start-Process -FilePath $NodePath -ArgumentList @($cli,'start','-p',[string]$Port,'-H','localhost') -WorkingDirectory $appRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    Wait-BazaaraLaunch ([pscustomobject]@{ App=$App; Port=$Port; Process=$process; ErrorLog=$stderr; OutputLog=$stdout })
}
