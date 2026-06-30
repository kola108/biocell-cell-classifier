---
name: stop-public
description: Stop serving the BioCell Analyzer — shut down the API server (:3000) and any public tunnel (Tailscale Funnel and/or Cloudflare cloudflared). The inverse of serve-public. Use when the user says "stop everything", "stop the server", "take it offline", "shut it down", "stop serving", or "kill the server and tunnel".
---

# Stop serving BioCell

Take the app offline: stop the **API server** (port 3000) and **any tunnel** exposing it
(Tailscale Funnel and/or Cloudflare `cloudflared`). Idempotent — safe to run when some or
all of these are already stopped. Does **not** delete data, sign out of Tailscale, or
uninstall anything.

Platform notes (this machine): Windows + PowerShell. Tailscale CLI at
`C:\Program Files\Tailscale\tailscale.exe`. Run the steps in one PowerShell call.

## Steps

1. **Disable the watchdog FIRST.** A scheduled task ("BioCell Watchdog", every 3 min) auto-restarts
   the server and re-enables the funnel — if you don't disable it first, the stop won't stick (it
   revives within ~3 min). Disable it before anything else:
   ```powershell
   schtasks /Change /TN "BioCell Watchdog" /DISABLE
   ```
   Ignore errors if the task doesn't exist (older setup).

2. **Turn off the Tailscale Funnel** (removes the public `*.ts.net` exposure; leaves
   Tailscale itself connected):
   ```powershell
   & "C:\Program Files\Tailscale\tailscale.exe" funnel --https=443 off
   ```
   Ignore errors if no funnel is configured.

3. **Stop the Cloudflare tunnel** (legacy quick tunnels), if running:
   ```powershell
   Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
   ```

4. **Stop the API server.** It runs under **PM2**, so a plain `Stop-Process` would just be
   auto-restarted — stop it through PM2 instead:
   ```powershell
   pm2 stop biocell    # keep it registered; `pm2 start biocell` brings it back
   ```
   Use `pm2 delete biocell ; pm2 save` only if you want it gone from the saved list (it
   would otherwise resurrect on next login). If PM2 isn't installed (older setup), fall back
   to the port owner:
   ```powershell
   $p = (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
   if ($p) { Stop-Process -Id $p -Force } else { Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force }
   ```

## Verify before finishing
- The watchdog is off: `schtasks /Query /TN "BioCell Watchdog" /FO LIST` shows `Status: Disabled`.
- `pm2 list` shows `biocell` as `stopped` (or gone, if deleted), nothing listening on :3000 (`Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue` returns nothing), and `Invoke-RestMethod http://localhost:3000/v1/health` throws (server down).
- No `cloudflared` process; `tailscale funnel status` shows no serve config.

## Report
- Confirm what was stopped (watchdog disabled / server / Tailscale funnel / cloudflared) and that
  the public URL is now offline.
- Note that the code, data, users, and Tailscale sign-in are untouched. To bring it back: run
  `serve-public`, or manually `pm2 start biocell` + `tailscale funnel --bg 3000` **and re-enable
  the watchdog** (`schtasks /Change /TN "BioCell Watchdog" /ENABLE`) — without that, auto-recovery
  stays off.

## Don'ts
- Don't delete anything under `data/`, don't reset the model, don't sign out of or
  uninstall Tailscale — this only **stops serving**.
