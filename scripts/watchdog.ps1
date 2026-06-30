# BioCell watchdog — keeps the public URL reachable.
# Runs every few minutes (scheduled task). If the API server is down it
# resurrects/restarts it under PM2; if the Tailscale funnel is off it re-enables
# it; then pings the public URL to keep its TLS session warm. Safe to run anytime.
$ErrorActionPreference = 'SilentlyContinue'
$env:Path = "$env:APPDATA\npm;C:\Program Files\nodejs;$env:Path"
$public = 'https://desktop-hn4d5vb.tail12b2e7.ts.net/v1/health'
$tailscale = 'C:\Program Files\Tailscale\tailscale.exe'

# 1) API server on :3000 healthy?
$up = $false
try { Invoke-RestMethod 'http://localhost:3000/v1/health' -TimeoutSec 6 | Out-Null; $up = $true } catch {}
if (-not $up) {
  # restore the saved PM2 process list, then make sure biocell is running
  pm2 resurrect 2>$null
  pm2 restart biocell 2>$null
}

# 2) Tailscale funnel on?
if (Test-Path $tailscale) {
  $status = & $tailscale funnel status 2>$null | Out-String
  if ($status -notmatch 'Funnel on') { & $tailscale funnel --bg 3000 2>$null }
}

# 3) Keep the funnel TLS warm so the first real visitor isn't slow.
try { Invoke-RestMethod $public -TimeoutSec 25 | Out-Null } catch {}
