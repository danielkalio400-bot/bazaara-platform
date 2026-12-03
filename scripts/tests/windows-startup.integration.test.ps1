[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$HelperPath,
    [Parameter(Mandatory=$true)][string]$ProjectRoot,
    [Parameter(Mandatory=$true)][string]$NodePath,
    [Parameter(Mandatory=$true)][int]$AppProcessId,
    [Parameter(Mandatory=$true)][int]$AppPort,
    [Parameter(Mandatory=$true)][int]$FixturePort
)
$ErrorActionPreference = 'Stop'
. $HelperPath
$script:checks = 0
function Assert-Startup($Condition, [string]$Message) {
    if (!$Condition) { throw $Message }
    $script:checks++
    Write-Host ('PASS ' + $Message)
}
$probe = Get-BazaaraLaunchProbe 'bazid-web' $AppPort
Assert-Startup ($probe.Uri -eq ('http://localhost:' + $AppPort + '/bazid/sign-in')) 'BazID readiness requests the sign-in page directly'
Assert-Startup (!(Test-BazaaraHttp ('http://localhost:' + $AppPort + '/') $probe.Pattern)) 'The actual root redirect is not mistaken for a 200 sign-in page'
Assert-Startup (Test-BazaaraHttp $probe.Uri $probe.Pattern) 'Actual production BazID HTML passes the PowerShell HTTP check'
$process = Get-Process -Id $AppProcessId
$launch = [pscustomobject]@{App='bazid-web';Port=$AppPort;Process=$process;ErrorLog=(Join-Path $ProjectRoot 'missing-test-error.log');OutputLog=(Join-Path $ProjectRoot 'missing-test-output.log')}
Wait-BazaaraLaunch $launch
Assert-Startup $true 'The actual PowerShell startup wait accepts the running BazID app'

# Mock only Windows port ownership/process creation. The reuse check still makes
# a real HTTP request to the actual Next.js production sign-in page.
$script:existingAppProcess = $AppProcessId
function Get-BazaaraPortOwners([string]$ProjectRoot, [int]$Port) { return $script:existingAppProcess }
function Stop-BazaaraPort([string]$ProjectRoot, [int]$Port) { throw 'A healthy existing BazID app must not be stopped.' }
function Start-Process { throw 'A healthy existing BazID app must not be duplicated.' }
Start-BazaaraWeb $ProjectRoot $NodePath 'bazid-web' $AppPort
Assert-Startup $true 'A healthy existing BazID app is reused without stopping or duplicating it'

$fixture = 'http://localhost:' + $FixturePort
Assert-Startup (!(Test-BazaaraHttp ($fixture + '/wrong-app') $probe.Pattern)) 'An unrelated 200 page fails the BazID identity check'
Assert-Startup (!(Test-BazaaraHttp ($fixture + '/redirect') $probe.Pattern)) 'Redirects remain disabled even when their target is healthy BazID'
Assert-Startup (!(Test-BazaaraHttp ($fixture + '/error') $probe.Pattern)) 'HTTP 500 fails even if the body contains the BazID title'
Assert-Startup (!(Test-BazaaraHttp ($fixture + '/slow') $probe.Pattern)) 'An unresponsive page fails the bounded HTTP check'
foreach ($app in @('auto-web','booking-web','baztune-web','bchat-web','weather-web','workspace-web')) {
    $other = Get-BazaaraLaunchProbe $app 3056
    Assert-Startup ($other.Uri.EndsWith('/') -and !($other.Pattern -eq $probe.Pattern)) ($app + ' retains its own root-page identity check')
}
$api = Get-BazaaraLaunchProbe 'auto-api' 4056
Assert-Startup ($api.Uri -eq 'http://127.0.0.1:4056/health') 'API readiness keeps IPv4 and its health endpoint'
$rejected = $false
try { Get-BazaaraLaunchProbe 'unrelated-app' 3004 | Out-Null } catch { $rejected = $true }
Assert-Startup $rejected 'Unknown apps cannot receive a generic readiness pass'
Write-Host ('STARTUP_CHECKS=' + $script:checks)
