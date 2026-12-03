[CmdletBinding()]
param(
 [string]$ProjectRoot,
 [ValidateSet('Plan','CheckVoice','Sample','Generate','Review','PublishTrip')][string]$Action='Plan',
 [ValidateSet('trip','seasonal')][string]$Catalog='seasonal',
 [ValidateSet('Rider','Driver','All')][string]$Scope='All',
 [string]$Only,[string]$VoiceId,[string]$Model,[switch]$Approve
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if(!$ProjectRoot){
 $candidates=@((Get-Location).Path,(Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
 if($env:USERPROFILE){$candidates+=(Join-Path $env:USERPROFILE 'bazaara\bazaara-platform')}
 foreach($candidate in $candidates){if(Test-Path -LiteralPath (Join-Path $candidate 'packages/drive-ui/src/Driver.tsx')){$ProjectRoot=$candidate;break}}
}
if(!$ProjectRoot){throw 'Pass -ProjectRoot with your existing Bazaara project.'}
$ProjectRoot=(Resolve-Path -LiteralPath $ProjectRoot).Path
$cli=Join-Path $ProjectRoot 'scripts/drive-announcements/elevenlabs/cli.mjs'
if(!(Test-Path -LiteralPath $cli)){throw 'Install the complete Lilly tools package first.'}
Get-Command node -ErrorAction Stop|Out-Null
if($Action -eq 'PublishTrip' -and ($Catalog -ne 'trip' -or !$Approve)){throw 'PublishTrip requires -Catalog trip -Approve after listening. Seasonal clips must be approved in Operations.'}
$common=@('--root',$ProjectRoot,'--catalog',$Catalog,'--scope',$Scope)
if($Only){$common+=@('--only',$Only)}
if($VoiceId){$common+=@('--voice',$VoiceId)}
if($Model){$common+=@('--model',$Model)}
$previousKey=[Environment]::GetEnvironmentVariable('ELEVENLABS_API_KEY','Process')
try{
 if($Action -in @('CheckVoice','Sample','Generate')){
  $configuration=& node $cli @common --action configuration
  if($LASTEXITCODE -ne 0){throw 'Voice configuration failed. No generation was started.'}
  $settings=($configuration -join "`n")|ConvertFrom-Json
  if(!$settings.keyAvailable){
   $secure=Read-Host 'Enter the ElevenLabs API key locally (hidden)' -AsSecureString
   $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
   try{[Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY',[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer),'Process')}
   finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$secure.Dispose()}
  }
 }
 $operation=switch($Action){'Plan'{'plan'}'CheckVoice'{'diagnose'}'Sample'{'sample'}'Generate'{'generate'}'Review'{'review'}'PublishTrip'{'publish'}}
 if($Approve){$common+='--approve'}
 & node $cli @common --action $operation
 if($LASTEXITCODE -ne 0){throw 'Lilly operation stopped. No automatic paid retry was made; inspect the provider message before retrying.'}
}finally{[Environment]::SetEnvironmentVariable('ELEVENLABS_API_KEY',$previousKey,'Process')}
