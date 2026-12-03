[CmdletBinding()]
param(
    [switch]$NoBrowser,
    [switch]$SkipInfrastructure
)

# BAZAARA_INFRA_REUSE_V1_1_BEGIN
function Test-BazaaraTcpPort {
    param(
        [Parameter(Mandatory = $true)][int]$Port,
        [string]$HostName = "127.0.0.1",
        [int]$TimeoutMs = 450
    )

    $Client = [System.Net.Sockets.TcpClient]::new()

    try {
        $Connect = $Client.ConnectAsync($HostName, $Port)

        if (-not $Connect.Wait($TimeoutMs)) {
            return $false
        }

        return $Client.Connected
    }
    catch {
        return $false
    }
    finally {
        $Client.Dispose()
    }
}

function Get-BazaaraDockerPortOwner {
    param(
        [Parameter(Mandatory = $true)][int]$Port
    )

    $Rows = @(
        & docker ps `
            --filter "publish=$Port" `
            --format "{{.ID}}|{{.Names}}|{{.Ports}}" `
            2>$null
    )

    if ($LASTEXITCODE -ne 0) {
        throw "Docker is not available. Start Docker Desktop and retry."
    }

    $First = $Rows | Select-Object -First 1

    if ([string]::IsNullOrWhiteSpace($First)) {
        return $null
    }

    $Parts = $First -split "\|", 3

    return [pscustomobject]@{
        Id    = $Parts[0]
        Name  = if ($Parts.Count -gt 1) { $Parts[1] } else { $Parts[0] }
        Ports = if ($Parts.Count -gt 2) { $Parts[2] } else { "" }
    }
}

function Wait-BazaaraPort {
    param(
        [Parameter(Mandatory = $true)][int]$Port,
        [int]$TimeoutSeconds = 30
    )

    $Deadline = (Get-Date).AddSeconds($TimeoutSeconds)

    do {
        if (Test-BazaaraTcpPort -Port $Port) {
            return
        }

        Start-Sleep -Milliseconds 500
    }
    while ((Get-Date) -lt $Deadline)

    throw "Timed out waiting for localhost:$Port."
}

function Start-BazaaraInfrastructureReuseAware {
    Write-Host ""
    Write-Host "=== Bazaara infrastructure ===" -ForegroundColor Cyan

    $Infra = @(
        [pscustomobject]@{
            Service = "postgres"
            Label = "PostgreSQL"
            PrimaryPort = 15433
            Ports = @(15433)
        },
        [pscustomobject]@{
            Service = "redis"
            Label = "Redis"
            PrimaryPort = 6380
            Ports = @(6380)
        },
        [pscustomobject]@{
            Service = "minio"
            Label = "MinIO"
            PrimaryPort = 9000
            Ports = @(9000, 9001)
        }
    )

    & docker info *> $null

    if ($LASTEXITCODE -ne 0) {
        throw "Docker Desktop is not available. Start Docker Desktop and retry."
    }

    $MissingServices = [System.Collections.Generic.List[string]]::new()
    $PortsToWaitFor = [System.Collections.Generic.List[int]]::new()

    foreach ($Item in $Infra) {
        $PrimaryOwner = Get-BazaaraDockerPortOwner -Port $Item.PrimaryPort

        if ($null -ne $PrimaryOwner) {
            Write-Host (
                "Reusing {0} from Docker container {1} on port {2}." -f `
                    $Item.Label,
                    $PrimaryOwner.Name,
                    $Item.PrimaryPort
            ) -ForegroundColor Green

            continue
        }

        if (Test-BazaaraTcpPort -Port $Item.PrimaryPort) {
            throw (
                "{0} port {1} is already open, but Docker does not report a container publishing it. " +
                "The startup script will not kill or replace an unknown process." -f `
                    $Item.Label,
                    $Item.PrimaryPort
            )
        }

        foreach ($Port in $Item.Ports) {
            if ($Port -eq $Item.PrimaryPort) {
                continue
            }

            $OtherOwner = Get-BazaaraDockerPortOwner -Port $Port

            if ($null -ne $OtherOwner) {
                throw (
                    "{0} cannot be started because required host port {1} is already published by Docker container {2}." -f `
                        $Item.Label,
                        $Port,
                        $OtherOwner.Name
                )
            }

            if (Test-BazaaraTcpPort -Port $Port) {
                throw (
                    "{0} cannot be started because required host port {1} is already in use outside Docker." -f `
                        $Item.Label,
                        $Port
                )
            }
        }

        $MissingServices.Add($Item.Service)
        $PortsToWaitFor.Add($Item.PrimaryPort)

        Write-Host (
            "{0} is not running on port {1}; it will be started from this repo." -f `
                $Item.Label,
                $Item.PrimaryPort
        ) -ForegroundColor Yellow
    }

    if ($MissingServices.Count -eq 0) {
        Write-Host "All required infrastructure is already available. Docker Compose startup skipped." -ForegroundColor Green
        return
    }

    $ComposeRoot = Split-Path -Parent $PSScriptRoot

    $ComposeArgs = @(
        "compose",
        "--project-directory", $ComposeRoot,
        "-f", (Join-Path $ComposeRoot "infrastructure/docker/docker-compose.yml"),
        "-f", (Join-Path $ComposeRoot "infrastructure/docker/docker-compose.override.yml"),
        "up",
        "-d",
        "--no-deps"
    ) + @($MissingServices)

    Write-Host ""
    Write-Host (
        "Starting only missing services: {0}" -f `
            ($MissingServices -join ", ")
    ) -ForegroundColor Cyan

    & docker @ComposeArgs

    if ($LASTEXITCODE -ne 0) {
        throw "docker compose up for missing infrastructure services failed."
    }

    foreach ($Port in $PortsToWaitFor) {
        Wait-BazaaraPort -Port $Port -TimeoutSeconds 30
    }

    Write-Host "Missing infrastructure services are ready." -ForegroundColor Green
}
# BAZAARA_INFRA_REUSE_V1_1_END

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root


function Import-DotEnvToProcess {
    param([string]$Path = '.env')
    if (-not (Test-Path $Path)) { return }
    foreach ($rawLine in Get-Content $Path) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith('#') -or $line -notmatch '^[A-Za-z_][A-Za-z0-9_]*\s*=') { continue }
        $parts = $line -split '=', 2
        $name = $parts[0].Trim()
        $value = $parts[1].Trim()
        if (($value.StartsWith('"') -and $value.EndsWith('"')) -or ($value.StartsWith("'") -and $value.EndsWith("'"))) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        if (-not [Environment]::GetEnvironmentVariable($name, 'Process')) {
            [Environment]::SetEnvironmentVariable($name, $value, 'Process')
        }
    }
}


# BAZAARA_UNIFIED_STARTUP_V2
$apps = @(
    # Shared API + Ecosystem 1
    @{ Ecosystem = 1; Name = 'Platform API';     Port = 4000; Script = 'dev:api' },
    @{ Ecosystem = 1; Name = 'Business';         Port = 3001; Script = 'dev:business' },
    @{ Ecosystem = 1; Name = 'Operations';       Port = 3002; Script = 'dev:operations' },
    @{ Ecosystem = 1; Name = 'Shopping';         Port = 3003; Script = 'dev:shopping' },
    @{ Ecosystem = 1; Name = 'BazID';            Port = 3004; Script = 'dev:bazid' },
    @{ Ecosystem = 1; Name = 'BAZAARA Platform'; Port = 3005; Script = 'dev:platform' },
    @{ Ecosystem = 1; Name = 'Grocery';          Port = 3006; Script = 'dev:grocery' },
    @{ Ecosystem = 1; Name = 'Food';             Port = 3007; Script = 'dev:food' },
    @{ Ecosystem = 1; Name = 'Logistics';        Port = 3008; Script = 'dev:logistics' },
    @{ Ecosystem = 1; Name = 'Drive';            Port = 3009; Script = 'dev:drive' },
    @{ Ecosystem = 1; Name = 'Wallet';           Port = 3010; Script = 'dev:wallet' },
    @{ Ecosystem = 1; Name = 'Pharmacy';         Port = 3011; Script = 'dev:pharmacy' },
    @{ Ecosystem = 1; Name = 'Bazasport';        Port = 3012; Script = 'dev:sport' },

    # Ecosystem 2 ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â Social, Media & Communication
    @{ Ecosystem = 2; Name = 'BChat';            Port = 3013; Script = 'dev:bchat' },
    @{ Ecosystem = 2; Name = 'ZimZam';           Port = 3014; Script = 'dev:zimzam' },
    @{ Ecosystem = 2; Name = 'BTune';            Port = 3015; Script = 'dev:btune' },
    @{ Ecosystem = 2; Name = 'Bicord';           Port = 3017; Script = 'dev:bicord' },
    @{ Ecosystem = 2; Name = 'BazCut';           Port = 3018; Script = 'dev:bazcut' },
    @{ Ecosystem = 2; Name = 'BSend';            Port = 3019; Script = 'dev:bsend' }
)

function Add-BazaaraWorkspaceApp {
    param(
        [Parameter(Mandatory = $true)][int]$Ecosystem,
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][int]$Port,
        [Parameter(Mandatory = $true)][string]$RelativePath
    )

    $packagePath = Join-Path $Root (Join-Path $RelativePath 'package.json')
    if (-not (Test-Path -LiteralPath $packagePath -PathType Leaf)) {
        return
    }

    try {
        $package = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json
        $workspaceName = [string]$package.name
    }
    catch {
        throw "Could not read workspace package: $packagePath"
    }

    if ([string]::IsNullOrWhiteSpace($workspaceName)) {
        throw "Workspace package has no name: $packagePath"
    }

    $script:apps += @{
        Ecosystem = $Ecosystem
        Name = $Name
        Port = $Port
        Workspace = $workspaceName
    }
}

# Ecosystem 3 occupies a separate range so it cannot collide with Ecosystem 2.
Add-BazaaraWorkspaceApp -Ecosystem 3 -Name 'Search'    -Port 3020 -RelativePath 'apps\search-web'
Add-BazaaraWorkspaceApp -Ecosystem 3 -Name 'Workspace' -Port 3021 -RelativePath 'apps\workspace-web'
Add-BazaaraWorkspaceApp -Ecosystem 3 -Name 'Box'       -Port 3022 -RelativePath 'apps\box-web'
Add-BazaaraWorkspaceApp -Ecosystem 2 -Name 'Biflix' -Port 3055 -RelativePath 'apps\biflix-web'
function Get-PortOwner([int]$Port) {
    $connection = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $connection) { return $null }
    $process = Get-Process -Id $connection.OwningProcess -ErrorAction SilentlyContinue
    return [PSCustomObject]@{ Port = $Port; Pid = $connection.OwningProcess; Process = $(if ($process) { $process.ProcessName } else { 'unknown' }) }
}

Write-Host 'BAZAARA Platform - unified local startup (Ecosystems 1, 2 and 3)' -ForegroundColor Cyan
Write-Host 'Existing BAZAARA processes from this repository will be reused.' -ForegroundColor DarkGray

function Get-BazaaraListenerState {
    param([Parameter(Mandatory = $true)][int]$Port)

    $owner = Get-PortOwner $Port
    if (-not $owner) { return $null }

    $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($owner.Pid)" -ErrorAction SilentlyContinue
    $commandLine = if ($processInfo) { [string]$processInfo.CommandLine } else { '' }
    $rootText = $Root.ToLowerInvariant()
    $commandText = $commandLine.ToLowerInvariant()

    $isBazaara = $commandText.Contains($rootText) -or $commandText.Contains('bazaara-platform')

    # Port 4000 may be a previously started BAZAARA API. Confirm it through the public liveness endpoint.
    if (-not $isBazaara -and $Port -eq 4000) {
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:4000/health/live' -TimeoutSec 2
            if ($response.StatusCode -eq 200) { $isBazaara = $true }
        }
        catch { }
    }

    return [pscustomobject]@{
        Owner = $owner
        IsBazaara = $isBazaara
        CommandLine = $commandLine
    }
}

$portConflicts = @()
$appsToStart = @()

foreach ($app in $apps) {
    $state = Get-BazaaraListenerState -Port $app.Port

    if (-not $state) {
        $appsToStart += $app
        continue
    }

    if ($state.IsBazaara) {
        Write-Host ("Reusing E{0} {1} on port {2} (PID {3})." -f $app.Ecosystem, $app.Name, $app.Port, $state.Owner.Pid) -ForegroundColor Green
        continue
    }

    $portConflicts += [pscustomobject]@{
        Ecosystem = $app.Ecosystem
        Name = $app.Name
        Port = $app.Port
        Pid = $state.Owner.Pid
        Process = $state.Owner.Process
    }
}

if ($portConflicts.Count -gt 0) {
    Write-Warning 'Some existing listeners could not be verified as BAZAARA. They will be left untouched. Missing services can still start.'
    $portConflicts | Format-Table -AutoSize
}
if (-not $SkipInfrastructure) {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker Desktop / docker CLI is required for PostgreSQL, Redis and MinIO.' }
Start-BazaaraInfrastructureReuseAware
}

if (-not (Test-Path '.env')) {
    Copy-Item '.env.example' '.env'
    Write-Host 'Created .env from .env.example. Review external provider values before production use.' -ForegroundColor Yellow
}
Import-DotEnvToProcess

foreach ($app in $appsToStart) {
    $title = "BAZAARA E$($app.Ecosystem) - $($app.Name) [$($app.Port)]"

    if ($app.ContainsKey('Workspace')) {
        $npmCommand = "npm.cmd run dev --workspace=$($app.Workspace)"
    }
    else {
        $npmCommand = "npm.cmd run $($app.Script)"
    }

    $safeRoot = $Root.Replace("'", "''")
    $safeTitle = $title.Replace("'", "''")
    $command = "Set-Location -LiteralPath '$safeRoot'; `$Host.UI.RawUI.WindowTitle = '$safeTitle'; $npmCommand"

    Start-Process powershell.exe -NoNewWindow -ArgumentList @( '-ExecutionPolicy', 'Bypass', '-Command', $command) | Out-Null
    Write-Host ("Starting E{0} {1} on port {2}." -f $app.Ecosystem, $app.Name, $app.Port) -ForegroundColor Cyan
    Start-Sleep -Milliseconds 250
}

Write-Host ''
Write-Host 'BAZAARA unified localhost registry:' -ForegroundColor Green
$apps | Sort-Object Port | ForEach-Object { Write-Host ("  E{0} {1,-18} http://localhost:{2}" -f $_.Ecosystem, $_.Name, $_.Port) }

$healthy = $false
for ($i = 0; $i -lt 60; $i++) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:4000/health/live' -TimeoutSec 2
        if ($response.StatusCode -eq 200) { $healthy = $true; break }
    } catch { }
    Start-Sleep -Seconds 1
}
if ($healthy) { Write-Host 'Platform API health check: OK' -ForegroundColor Green }
else { Write-Host 'Platform API did not become healthy within 60 seconds; inspect its PowerShell window.' -ForegroundColor Yellow }


# V4 replaces this legacy auto-start block; old launcher remains available for manual use.

if (-not $NoBrowser) { Start-Process 'http://localhost:3005' }

# V4 replaces this legacy auto-start block; old launcher remains available for manual use.


# BAZAARA_FULL_MANAGED_V5_BEGIN
# Integrated managed startup implementation.

if ($PSVersionTable.PSVersion -lt [version]'5.1') {
    throw 'PowerShell 5.1 or newer is required.'
}

& {
[CmdletBinding()]
param(
    [string]$RepoRoot = (Join-Path $env:USERPROFILE 'Bazaara\bazaara-platform'),
    [int]$ApiWaitSeconds = 20,
    [int]$WebWaitSeconds = 30,
    [int]$PauseBetweenProductsSeconds = 2,
    [int]$MinFreeRamMB = 450,
    [switch]$IgnoreMemoryGuard
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = [IO.Path]::GetFullPath($RepoRoot)
$logRoot = Join-Path $repo '.bazaara-logs\e3-managed-v5'
New-Item -ItemType Directory -Path $logRoot -Force | Out-Null

function Test-Tcp([int]$Port) {
    foreach ($address in @('127.0.0.1', '::1')) {
        $ip = [System.Net.IPAddress]::Parse($address)
        $client = [System.Net.Sockets.TcpClient]::new(
            $ip.AddressFamily
        )

        try {
            $async = $client.BeginConnect(
                $ip, $Port, $null, $null
            )

            if (-not $async.AsyncWaitHandle.WaitOne(400)) {
                continue
            }

            try {
                $client.EndConnect($async)
                return $true
            }
            catch {
                continue
            }
        }
        catch {
            continue
        }
        finally {
            $client.Dispose()
        }
    }

    return $false
}
function Get-Owner([int]$Port, [int]$TrustedAncestorId = 0) {
    $connections = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    if ($connections.Count -eq 0) { return $null }
    $ownerIds = @($connections | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($ownerIds.Count -ne 1) {
        return [pscustomobject]@{ Pid = 0; Verified = $false; Reason = 'MULTIPLE_OWNERS' }
    }
    $ownerId = [int]$ownerIds[0]
    $currentId = $ownerId
    $seen = @{}
    $repoNormalized = $repo.TrimEnd('\') + '\'
    for ($depth = 0; $depth -lt 12 -and $currentId -gt 0; $depth++) {
        if ($seen.ContainsKey($currentId)) { break }
        $seen[$currentId] = $true
        if ($TrustedAncestorId -gt 0 -and $currentId -eq $TrustedAncestorId) {
            return [pscustomobject]@{ Pid = $ownerId; Verified = $true; Reason = 'LAUNCHED_PROCESS_TREE' }
        }
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $currentId" -ErrorAction SilentlyContinue
        if ($null -eq $proc) { break }
        $cmd = ([string]$proc.CommandLine).Replace('/', '\')
        if ($cmd.IndexOf($repoNormalized, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            return [pscustomobject]@{ Pid = $ownerId; Verified = $true; Reason = 'REPOSITORY_PROCESS_TREE' }
        }
        $currentId = [int]$proc.ParentProcessId
    }
    # Liveness by itself cannot prove process ownership. Do not stop, reuse as
    # confirmed BAZAARA, or overwrite an unidentified port occupant.
    return [pscustomobject]@{ Pid = $ownerId; Verified = $false; Reason = 'OWNERSHIP_UNVERIFIED' }
}
function Wait-Port([int]$Port, [int]$Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    do {
        if (Test-Tcp $Port) { return $true }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $deadline)
    return $false
}
function Free-RamMB {
    $os = Get-CimInstance Win32_OperatingSystem
    return [math]::Round([double]$os.FreePhysicalMemory / 1024, 0)
}
function Ensure-Memory {
    if ($IgnoreMemoryGuard) { return }
    $available = Free-RamMB
    if ($available -lt $MinFreeRamMB) {
        throw "Memory safety stop: only $available MB RAM free (minimum $MinFreeRamMB MB). Already started services stay running. See the status table and logs; consider more RAM or production-mode builds."
    }
}
function Get-Package([string]$Path) {
    $file = Join-Path $Path 'package.json'
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return $null }
    $package = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
    if (-not $package.scripts.dev) { return $null }
    return $package
}
function Start-Workspace([string]$Slug, [string]$Kind, [int]$Port, [int]$WaitSeconds) {
    $folder = if ($Kind -eq 'api') { Join-Path $repo ("services\$Slug-api") } else { Join-Path $repo ("apps\$Slug-web") }
    $label = "$Slug $Kind"
    $package = Get-Package $folder
    if ($null -eq $package) {
        Write-Warning "[MISSING] $label package/dev script: $folder"
        return 'MISSING'
    }
    if (Test-Tcp $Port) {
        $owner = Get-Owner $Port
        if ($null -ne $owner -and $owner.Verified) {
            Write-Host "[REUSE] $label -> $Port (PID $($owner.Pid))" -ForegroundColor Green
            return 'REUSED'
        }
        $pidLabel = if ($null -ne $owner) { [string]$owner.Pid } else { 'unknown' }
        Write-Warning "[OCCUPIED_UNVERIFIED] $label -> $Port (PID $pidLabel). Left untouched; other products will continue."
        return 'OCCUPIED_UNVERIFIED'
    }
    Ensure-Memory
    $safe = "$Slug-$Kind-$Port"
    $out = Join-Path $logRoot "$safe.out.log"
    $err = Join-Path $logRoot "$safe.err.log"
    # Root workspace can contain conflicting npm workspace flags. Running in the
    # exact package directory isolates each dev script without altering the repo.
    $previousPort = $env:PORT
    $previousTelemetry = $env:NEXT_TELEMETRY_DISABLED
    try {
        $env:PORT = [string]$Port
        $env:NEXT_TELEMETRY_DISABLED = '1'
        $launched = Start-Process -FilePath 'npm.cmd' -ArgumentList @('run', 'dev', '--workspaces=false') `
            -WorkingDirectory $folder -RedirectStandardOutput $out `
            -RedirectStandardError $err -WindowStyle Hidden -PassThru
    }
    finally {
        if ($null -eq $previousPort) { Remove-Item Env:PORT -ErrorAction SilentlyContinue } else { $env:PORT = $previousPort }
        if ($null -eq $previousTelemetry) { Remove-Item Env:NEXT_TELEMETRY_DISABLED -ErrorAction SilentlyContinue } else { $env:NEXT_TELEMETRY_DISABLED = $previousTelemetry }
    }
    if (Wait-Port $Port $WaitSeconds) {
        $owner = Get-Owner -Port $Port -TrustedAncestorId ([int]$launched.Id)
        if ($null -eq $owner -or -not $owner.Verified) {
            Write-Warning "[OCCUPIED_UNVERIFIED] $label -> $Port appeared, but launcher ownership is unverified. Left untouched."
            return 'OCCUPIED_UNVERIFIED'
        }
        Write-Host "[READY] $label -> $Port (PID $($owner.Pid))" -ForegroundColor Green
        return 'READY'
    }
    Write-Warning "[TIMEOUT] $label -> $Port. Review $err and $out"
    return 'TIMEOUT'
}

# The legacy master starts E1, E2, Search, Workspace and Box. This launcher
# supplies their separate APIs and then ALL installed E3 Docs/Bulk/Wave3 apps.
$preflight = @(
    @{ Slug='search'; Name='Search'; Api=4020 },
    @{ Slug='box'; Name='Box'; Api=4022 }
)
$products = @(
    @{ Slug='docs'; Name='Docs'; Web=3023; Api=4023 },
    @{ Slug='sheets'; Name='Sheets'; Web=3024; Api=4024 },
    @{ Slug='slides'; Name='Slides'; Web=3025; Api=4025 },
    @{ Slug='forms'; Name='Forms'; Web=3026; Api=4026 },
    @{ Slug='notes'; Name='Notes'; Web=3027; Api=4027 },
    @{ Slug='calendar'; Name='Calendar'; Web=3028; Api=4028 },
    @{ Slug='contacts'; Name='Contacts'; Web=3029; Api=4029 },
    @{ Slug='photos'; Name='Photos'; Web=3030; Api=4030 },
    @{ Slug='vault'; Name='Vault'; Web=3031; Api=4031 },
    @{ Slug='spaces'; Name='Spaces'; Web=3032; Api=4032 },
    @{ Slug='boards'; Name='Boards'; Web=3033; Api=4033 },
    @{ Slug='projects'; Name='Projects'; Web=3034; Api=4034 },
    @{ Slug='flow'; Name='Flow'; Web=3035; Api=4035 },
    @{ Slug='bmail'; Name='Bmail'; Web=3036; Api=4036 },
    @{ Slug='bazmeet'; Name='BazMeet'; Web=3037; Api=4037 },
    @{ Slug='bmap'; Name='BMap'; Web=3038; Api=4038 },
    @{ Slug='translate'; Name='Translate'; Web=3039; Api=4039 },
    @{ Slug='news'; Name='News'; Web=3040; Api=4040 },
    @{ Slug='bazlens'; Name='BazLens'; Web=3041; Api=4041 },
    @{ Slug='sites'; Name='Sites'; Web=3042; Api=4042 },
    @{ Slug='bcloud'; Name='BCloud'; Web=3043; Api=4043 },
    @{ Slug='admin'; Name='Admin'; Web=3044; Api=4044 },
    @{ Slug='tasks'; Name='Tasks'; Web=3045; Api=4045 },
    @{ Slug='groups'; Name='Groups'; Web=3046; Api=4046 },
    @{ Slug='marketplace'; Name='Marketplace'; Web=3047; Api=4047 },
    @{ Slug='learn'; Name='Learn'; Web=3048; Api=4048 },
    @{ Slug='bazstore'; Name='BazStore'; Web=3049; Api=4049 },
    @{ Slug='bazgames'; Name='BazGames'; Web=3050; Api=4050 },
    @{ Slug='one'; Name='Bazaara One'; Web=3051; Api=4051 },
    @{ Slug='analytics'; Name='Analytics'; Web=3052; Api=4052 },
    @{ Slug='bazservices'; Name='BazServices'; Web=3053; Api=4053 },
    @{ Slug='bazshield'; Name='BazShield'; Web=3054; Api=4054 }
)

Write-Host "`nBAZAARA E3 managed V5 full start | $($products.Count) later products + Search/Box APIs" -ForegroundColor Cyan
Write-Host "Logs: $logRoot" -ForegroundColor DarkGray
$report = @()
foreach ($service in $preflight) {
    try {
        $state = Start-Workspace -Slug $service.Slug -Kind 'api' -Port $service.Api -WaitSeconds $ApiWaitSeconds
    }
    catch {
        $state = 'ERROR'
        Write-Warning ("Preflight $($service.Name): " + $_.Exception.Message)
        if ($_.Exception.Message -like 'Memory safety stop:*') { break }
    }
    $report += [pscustomobject]@{ Product=$service.Name; Kind='API'; Port=$service.Api; State=$state }
}
foreach ($p in $products) {
    try {
        $apiState = Start-Workspace -Slug $p.Slug -Kind 'api' -Port $p.Api -WaitSeconds $ApiWaitSeconds
        $report += [pscustomobject]@{ Product=$p.Name; Kind='API'; Port=$p.Api; State=$apiState }
        $webState = Start-Workspace -Slug $p.Slug -Kind 'web' -Port $p.Web -WaitSeconds $WebWaitSeconds
        $report += [pscustomobject]@{ Product=$p.Name; Kind='WEB'; Port=$p.Web; State=$webState }
        Start-Sleep -Seconds $PauseBetweenProductsSeconds
    }
    catch {
        $report += [pscustomobject]@{ Product=$p.Name; Kind='START'; Port=$p.Web; State='ERROR' }
        Write-Warning ("$($p.Name): " + $_.Exception.Message)
        if ($_.Exception.Message -like 'Memory safety stop:*') { break }
    }
}
Write-Host "`nBAZAARA E3 managed startup status" -ForegroundColor Cyan
$report | Format-Table -AutoSize
$csv = Join-Path $logRoot 'latest-status.csv'
$report | Export-Csv -LiteralPath $csv -NoTypeInformation -Encoding UTF8
$failures = @($report | Where-Object { $_.State -notin @('READY','REUSED') })
Write-Host "Status saved: $csv" -ForegroundColor Cyan
if ($failures.Count -gt 0) {
    Write-Warning "$($failures.Count) service checks did not succeed. Review the status and logs; existing services were preserved."
} else {
    Write-Host 'All installed E3 managed service checks passed; application functionality still requires testing.' -ForegroundColor Green
}

Write-Host "`nE3 website port inventory (3020-3054)" -ForegroundColor Cyan
$inventory = foreach ($port in 3020..3054) {
    $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
    [pscustomobject]@{
        Port = $port
        State = if ($listeners.Count -gt 0) { 'LISTENING' } else { 'NOT_LISTENING' }
        Pid = (@($listeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ',')
    }
}
$inventory | Format-Table -AutoSize
$inventory | Export-Csv -LiteralPath (Join-Path $logRoot 'latest-web-ports.csv') -NoTypeInformation -Encoding UTF8

} -RepoRoot $Root

# BAZAARA_FULL_MANAGED_V5_END
