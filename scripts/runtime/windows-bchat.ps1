Set-StrictMode -Version Latest
function Get-BazaaraBChatStatus([string]$ProjectRoot,[string]$NodePath,[string]$Command='probe') {
    $text=@(& $NodePath (Join-Path $ProjectRoot 'scripts\runtime\bchat-local.mjs') $Command $ProjectRoot)
    if ($LASTEXITCODE -ne 0) { throw 'BChat configuration could not be checked. Its environment and records were retained.' }
    return (($text -join "`n") | ConvertFrom-Json)
}
function Start-BazaaraBChatAPI([string]$ProjectRoot,[string]$NodePath) {
    $plan=Get-BazaaraBChatStatus $ProjectRoot $NodePath 'plan'
    if (!$plan.local) {
        $status=Get-BazaaraBChatStatus $ProjectRoot $NodePath
        if (!$status.ready) { throw 'The configured HTTPS BChat API is unavailable. Its address was retained; no local replacement was started.' }
        Write-Host 'Configured HTTPS BChat API is ready.' -ForegroundColor Cyan
        return
    }
    $port=[int]$plan.port
    $owners=@(Get-BazaaraPortOwners $ProjectRoot $port)
    $status=Get-BazaaraBChatStatus $ProjectRoot $NodePath
    if ($owners.Count -gt 0 -and $status.ready) { Write-Host ('BChat API is already ready: ' + $plan.origin) -ForegroundColor Cyan; return }
    if ($owners.Count -gt 0) { Stop-BazaaraPort $ProjectRoot $port }
    $serviceRoot=Join-Path $ProjectRoot 'services\bchat-api'
    $stdout=Join-Path $serviceRoot 'bazaara-start.stdout.log'
    $stderr=Join-Path $serviceRoot 'bazaara-start.stderr.log'
    $entry='"' + (Join-Path $ProjectRoot 'scripts\runtime\bchat-local.mjs') + '"'
    $rootArgument='"' + $ProjectRoot + '"'
    $process=Start-Process -FilePath $NodePath -ArgumentList @($entry,'start-api',$rootArgument) -WorkingDirectory $serviceRoot -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    $deadline=[DateTime]::UtcNow.AddSeconds(40)
    do {
        $process.Refresh()
        if ($process.HasExited) { throw ('BChat API exited before startup. ' + (Get-BazaaraStartupDetails $stderr $stdout) + "`nLog: " + $stderr) }
        $status=Get-BazaaraBChatStatus $ProjectRoot $NodePath
        if ($status.ready) { break }
        if ([DateTime]::UtcNow -ge $deadline) { throw ('BChat API did not become ready. ' + (Get-BazaaraStartupDetails $stderr $stdout) + "`nLog: " + $stderr) }
        Start-Sleep -Milliseconds 300
    } while ($true)
    Write-Host ('BChat API ready: ' + $plan.origin) -ForegroundColor Cyan
    if (!$status.phoneVerification) { Write-Host 'BChat phone verification has no configured delivery adapter. No test-code fallback was enabled.' }
}
function Confirm-BazaaraBChatWeb([string]$ProjectRoot,[string]$NodePath) {
    $deadline=[DateTime]::UtcNow.AddSeconds(40)
    do {
        $status=Get-BazaaraBChatStatus $ProjectRoot $NodePath 'probe-web'
        if ($status.ready) { Write-Host 'BChat web proxy and native API are ready.' -ForegroundColor Cyan; return }
        if ([DateTime]::UtcNow -ge $deadline) { throw 'BChat page opened but its capabilities proxy is unavailable. Check apps/bchat-web BCHAT_API_ORIGIN and its server log; connected startup was not marked ready.' }
        Start-Sleep -Milliseconds 300
    } while ($true)
}
