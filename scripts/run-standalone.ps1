$ErrorActionPreference = "SilentlyContinue"
$ProjectDir = "E:\Designs\Antigravety Project\YouTube Shorts"
$LogDir = Join-Path $ProjectDir ".autopilot"
$LogFile = Join-Path $LogDir "server.log"
$PidFile = Join-Path $LogDir "server.pid"

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
Set-Location $ProjectDir

# Prevent duplicate instances if port 5173 is already served by Vividly Vibe Studio
if (Test-Path $PidFile) {
  $oldPid = Get-Content $PidFile | Select-Object -First 1
  if ($oldPid -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) {
    exit 0
  }
}

$PID | Out-File -FilePath $PidFile -Encoding ascii -Force

while ($true) {
  $stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Add-Content -Path $LogFile -Value "[$stamp] Starting Vividly Vibe Studio standalone server..."
  & node "server/standaloneServer.mjs" *>> $LogFile
  $stampEnd = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
  Add-Content -Path $LogFile -Value "[$stampEnd] Server exited; restarting in 5s..."
  Start-Sleep -Seconds 5
}
