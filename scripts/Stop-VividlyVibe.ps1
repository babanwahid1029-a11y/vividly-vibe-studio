$ProjectDir = "E:\Designs\Antigravety Project\YouTube Shorts"
$PidFile = Join-Path $ProjectDir ".autopilot\server.pid"

if (Test-Path $PidFile) {
  $guardPid = Get-Content $PidFile | Select-Object -First 1
  if ($guardPid) { Stop-Process -Id $guardPid -Force -ErrorAction SilentlyContinue }
  Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
}

Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -match "standaloneServer\.mjs"
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

Write-Host "Vividly Vibe Studio background server stopped."
