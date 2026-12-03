[CmdletBinding()]
param([string]$ProjectRoot,[switch]$ApplyMigrations,[switch]$StartApi)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
function Assert-Success([string]$Step){if($LASTEXITCODE -ne 0){throw "$Step failed (exit $LASTEXITCODE). No later step was executed."}}
if(!$ProjectRoot){
 $candidates=@((Get-Location).Path,(Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
 if($env:USERPROFILE){$candidates+=(Join-Path $env:USERPROFILE 'bazaara\bazaara-platform')}
 foreach($candidate in $candidates){if(Test-Path -LiteralPath (Join-Path $candidate 'scripts/validation/drive-setup-check.mjs')){$ProjectRoot=$candidate;break}}
}
if(!$ProjectRoot){throw 'Project not found. Pass -ProjectRoot with the existing Bazaara project folder.'}
$ProjectRoot=(Resolve-Path -LiteralPath $ProjectRoot).Path
foreach($relative in @('package.json','.env','packages/db/prisma/schema.prisma','infrastructure/database/db-command.mjs','scripts/validation/drive-setup-check.mjs')){if(!(Test-Path -LiteralPath (Join-Path $ProjectRoot $relative) -PathType Leaf)){throw "Missing prerequisite: $relative"}}
Get-Command node -ErrorAction Stop | Out-Null
Push-Location $ProjectRoot
try{
 $targetText=& node --env-file=.env ./scripts/validation/drive-setup-check.mjs target
 Assert-Success 'Database target detection'
 $target=($targetText -join "`n")|ConvertFrom-Json
 Write-Host ("Database target: {0}:{1}/{2}" -f $target.host,$target.port,$target.database)
 if($ApplyMigrations){
  if($target.host -notin @('localhost','127.0.0.1','[::1]')){throw 'Automatic backup supports local Docker PostgreSQL. Back up an external database using its provider before applying migrations separately.'}
  Get-Command docker -ErrorAction Stop | Out-Null
  $descriptions=& docker ps --format '{{json .}}'
  Assert-Success 'Docker database discovery'
  $databaseContainers=@()
  foreach($description in $descriptions){$entry=$description|ConvertFrom-Json;if($entry.Ports -match (':'+[regex]::Escape([string]$target.port)+'->5432/tcp(?:,|$)')){$databaseContainers+=$entry.Names}}
  if($databaseContainers.Count -ne 1){throw 'Could not uniquely identify the PostgreSQL container for the configured port. No migration started.'}
  $container=$databaseContainers[0]
  $dbUser=& docker exec $container printenv POSTGRES_USER
  Assert-Success 'Backup user detection'
  if(!$dbUser){$dbUser='postgres'}
  $directory=Join-Path (Split-Path $ProjectRoot -Parent) 'database-backups'
  New-Item -ItemType Directory -Force -Path $directory|Out-Null
  $identifier=[guid]::NewGuid().ToString('N')
  $containerBackup='/tmp/bazaara-drive-'+$identifier+'.dump'
  $backup=Join-Path $directory ('bazaara-'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+$identifier+'.dump')
  & docker exec $container pg_dump --username $dbUser --dbname $target.database --format custom --file $containerBackup
  Assert-Success 'Pre-migration database backup'
  & docker exec $container pg_restore --list $containerBackup | Out-Null
  Assert-Success 'Backup archive structure check'
  & docker cp ($container+':'+$containerBackup) $backup
  Assert-Success 'Copying database backup'
  if(!(Test-Path -LiteralPath $backup) -or (Get-Item -LiteralPath $backup).Length -eq 0){throw 'Backup missing or empty. No migration started.'}
  Write-Host "Backup saved: $backup"
  Write-Host ('Backup SHA256: '+(Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash)
  # Retain both copies. Never automatically reset or restore a database.
 }
 & node ./infrastructure/database/db-command.mjs validate
 Assert-Success 'Schema validation'
 & node ./infrastructure/database/db-command.mjs generate
 Assert-Success 'Prisma generation (stop the API first if files are locked)'
 & node --env-file=.env ./scripts/validation/drive-setup-check.mjs models
 Assert-Success 'Generated models and QR dependency check'
 if($ApplyMigrations){& node ./infrastructure/database/db-command.mjs deploy;Assert-Success 'Migration deployment'}
 & node --env-file=.env ./scripts/validation/drive-setup-check.mjs tables
 Assert-Success 'Drive table verification'
 & node ./infrastructure/database/db-command.mjs status
 Assert-Success 'Migration history verification'
 Write-Host 'Drive setup checks passed. No seed, reset or data-loss command was run.' -ForegroundColor Green
 if($StartApi){& node --env-file=.env --import tsx ./services/platform-api/src/server.ts;Assert-Success 'Platform API'}
}finally{Pop-Location}
