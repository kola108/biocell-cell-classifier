---
name: serve-public
description: Launch the BioCell Analyzer (web UI + API on one origin) and expose it on the public internet over an HTTPS tunnel — a durable Tailscale Funnel by default (stable hostname, survives reboot/logout). Use when the user wants to "go public", "launch FE and BE", "give an external/public link", "share the app with other PCs", or "start the app and create external access".
---

# Serve BioCell publicly

Build + run the whole app as a **single origin** (the API server serves the built
Angular app via `STATIC_DIR`) and expose it with a **durable Tailscale Funnel**, then
report the **stable** public HTTPS URL. One process, one URL — external users just open
the link, sign in, and use it (the SPA auto-targets the same origin, so nothing to
configure).

**Use the Tailscale Funnel, not a cloudflared quick tunnel** (see "Why Tailscale, not a
quick tunnel" below). The Funnel runs inside the Tailscale **service** (`tailscaled`), so
it survives this session ending, logout, and reboot, and its hostname never changes. The
watchdog re-enables it if it ever drops. A cloudflared quick tunnel is the opposite: it
dies with the launching session, hands out a throwaway URL that changes every restart, and
is **not** watchdog-managed — only use it for one-off throwaway sharing (see Variants).

Platform notes (this machine): Windows + PowerShell. Node is at `C:\Program Files\nodejs`.
Call npm as `& "C:\Program Files\nodejs\npm.cmd"` (the `npm.ps1` shim is blocked by
execution policy). Run any long-lived foreground process (e.g. the dev servers, a quick
tunnel) in the **background** and read its output files for status/URLs — but the Funnel
and PM2 are already daemonized, so they don't need backgrounding.

## Why Tailscale, not a quick tunnel (root cause of past outages)
A `cloudflared tunnel --url …` quick tunnel launched from a Claude/terminal session is a
**session-bound** child process: when that session ends (or the agent tears down), the
process is killed and the public link goes dead — with no recovery, because `watchdog.ps1`
only re-enables the **Tailscale** funnel, never cloudflared. Its `*.trycloudflare.com`
hostname is also ephemeral (new name on every restart). The Tailscale Funnel has neither
problem, so it is the default and the only path the watchdog keeps alive.

## Preconditions (check, fix if needed)
1. **Security gate must be green** (CLAUDE.md §5) before exposing anything:
   - `packages/server/.env` exists with a strong random `JWT_SECRET` (not the placeholder) and `TRUST_PROXY=1` (hop count for the one tunnel — **not** `true`, which lets clients spoof `X-Forwarded-For` and makes express-rate-limit throw).
   - `packages/server/data/users.json` holds **bcrypt** hashes (`$2a$…`), not plaintext.
   - `STATIC_DIR=../../frontend/dist/frontend/browser` is set in `.env`.
   If any is missing, stop and fix it first — do not expose plaintext creds.
2. **Tailscale installed, signed in, and Funnel enabled for the tailnet.** Check:
   `Get-Command "C:\Program Files\Tailscale\tailscale.exe"` and `& "C:\Program Files\Tailscale\tailscale.exe" status`.
   One-time setup (interactive — needs the user): `winget install Tailscale.Tailscale`, sign
   in (`tailscale up` / tray → Log in), and enable Funnel for the tailnet via the
   admin-console link the CLI prints. **This deployment is already set up; its permanent
   host is `https://desktop-hn4d5vb.tail12b2e7.ts.net`.**
3. **PM2 installed** (durable process supervisor). Check: `Get-Command pm2`. If missing:
   `& "C:\Program Files\nodejs\npm.cmd" install -g pm2 pm2-windows-startup`.
4. **ConvNeXt model present** (the live backbone, `EMBEDDER=convnext`). Check
   `packages/server/models/convnextv2-tiny.onnx` exists (~110 MB, gitignored). If missing:
   `cd E:\Claude\packages\server ; & "C:\Program Files\nodejs\npm.cmd" run fetch-model`.
   (To run the legacy MobileNet backbone instead, set `EMBEDDER=mobilenet` in `.env`.)

## Steps

1. **Build the web app** (the server serves these static files):
   ```powershell
   cd E:\Claude\frontend ; & "C:\Program Files\nodejs\npm.cmd" run build
   ```
   Confirm output at `frontend/dist/frontend/browser/index.html`.

2. **Start the API server under PM2** (serves UI + API on :3000). PM2 keeps it alive —
   auto-restarts on crash and, via the saved process list + login entry, survives logout
   and reboot:
   ```powershell
   cd E:\Claude\packages\server ; pm2 start ecosystem.config.cjs ; pm2 save
   ```
   If `biocell` is already registered, just (re)start it: `pm2 restart biocell`. One-time
   boot setup (already done on this machine): `pm2-startup install` adds a login entry that
   runs `pm2 resurrect`. Then verify health (poll until ok — model load takes a few seconds):
   ```powershell
   Invoke-RestMethod http://localhost:3000/v1/health   # { ok:true, modelLoaded, classes }
   ```
   Also confirm the SPA is served: `Invoke-WebRequest http://localhost:3000/ -UseBasicParsing` returns 200.
   **After a frontend rebuild, no restart is needed** — the server serves `dist` from disk
   with no-cache `index.html`, so just reload. Restart (`pm2 restart biocell`) only for
   **backend** code changes.

3. **Expose it with the Tailscale Funnel** (durable; runs in the Tailscale service, so it
   survives this session, logout, and reboot):
   ```powershell
   & "C:\Program Files\Tailscale\tailscale.exe" funnel --bg 3000
   & "C:\Program Files\Tailscale\tailscale.exe" funnel status   # shows the URL + "Funnel on"
   ```
   `--bg` registers it with `tailscaled` (do **not** background this with the Bash tool — it
   returns immediately and the funnel persists on its own). If `funnel status` already shows
   `Funnel on` for `https://desktop-hn4d5vb.tail12b2e7.ts.net`, it's already up — skip.

4. **The public URL is the permanent host**: `https://desktop-hn4d5vb.tail12b2e7.ts.net`
   (from `funnel status`). It does not change between runs.

5. **Arm the watchdog** (auto-recovery). Ensure the "BioCell Watchdog" task exists and is
   **enabled** (`stop-public` disables it):
   ```powershell
   schtasks /Create /TN "BioCell Watchdog" /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File E:\Claude\scripts\watchdog.ps1" /SC MINUTE /MO 3 /F
   schtasks /Change /TN "BioCell Watchdog" /ENABLE
   ```
   It re-checks every 3 min: restarts the server (`pm2 resurrect` + restart) if down, re-enables
   the **Tailscale funnel** if off, and pings the public URL to keep its TLS warm.

6. **Report** to the user:
   - The **stable** public URL: `https://desktop-hn4d5vb.tail12b2e7.ts.net` (open in any browser, anywhere — it stays the same across restarts).
   - Login reminder: use the admin / user accounts from `packages/server/data/users.json` (local, gitignored; created via `npm run hash-password`). Don't publish real credentials.
   - The PC must stay on. Everything is self-healing: PM2 keeps the server up (auto-restart on crash, resurrect on login), the Funnel runs as a service, and the watchdog re-enables both every 3 min. First request after idle may take ~30 s while the TLS cert wakes.

## Verify before finishing (MUST test the EXTERNAL path — not the local one)
⚠️ A `curl`/`Invoke-RestMethod` to the `ts.net` URL **from this machine is a false positive**: MagicDNS
resolves the name to the node's internal `100.x` and reaches it locally even when Funnel is NOT public.
Always verify with an **external resolver**:
1. **Public DNS must resolve to Funnel ingress IPs (185.40.234.x / 2a00:dd80::), NOT `100.x` and NOT NXDOMAIN:**
   `curl -s "https://dns.google/resolve?name=desktop-hn4d5vb.tail12b2e7.ts.net&type=A"` → expect `"Status":0` with `185.40.234.x` answers. `Status:3` (NXDOMAIN) or a `100.x` answer means Funnel is **not** public → external users can't connect.
2. **If NXDOMAIN / not public:** the HTTPS cert probably isn't provisioned. Run `& "C:\Program Files\Tailscale\tailscale.exe" cert desktop-hn4d5vb.tail12b2e7.ts.net` (this triggers Tailscale to publish the public record), then `tailscale funnel --https=443 off ; tailscale funnel --bg 3000`, and re-check step 1. **Delete any `*.crt`/`*.key` the command writes to the repo dir — never commit keys.**
3. **Hit the public ingress IP directly** (true external path): `curl -s -o NUL -w "%{http_code}" --resolve "desktop-hn4d5vb.tail12b2e7.ts.net:443:<ingressIP>" https://desktop-hn4d5vb.tail12b2e7.ts.net/v1/health` → expect `200`.
- Then the SPA loads: `Invoke-WebRequest https://desktop-hn4d5vb.tail12b2e7.ts.net/ -UseBasicParsing` returns 200.

## Stability (keep it reachable)
- A **watchdog** scheduled task ("BioCell Watchdog", `scripts/watchdog.ps1`) runs every 3 min: if the server is down it `pm2 resurrect` + restarts `biocell`; if the **Tailscale funnel** is off it re-enables it (`funnel --bg 3000`); then it pings the public URL to keep its TLS warm. Recreate with `schtasks /Create /TN "BioCell Watchdog" /TR "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File E:\Claude\scripts\watchdog.ps1" /SC MINUTE /MO 3 /F`.
- This host is on **Wi-Fi** (Realtek 8852BE) — the main source of intermittent drops. Prefer **Ethernet**; otherwise disable the adapter's power-saving (Device Manager → Power Management). Sleep/hibernate are already **Never**; **Fast Startup** should be off for clean reboots.

## Variants
- **Throwaway link (cloudflared quick tunnel) — NOT durable, use only for one-off sharing.**
  ⚠️ This process **dies when the session that launched it ends**, its URL **changes every
  restart**, and the **watchdog does not manage it** — so the link will go dead and won't
  come back on its own. Prefer the Tailscale Funnel above. If you genuinely need a one-time
  cloudflared link, do steps 1–2 then run it in the **background** and grep its output for
  the URL:
  ```powershell
  cloudflared tunnel --url http://localhost:3000   # run in background; prints https://<random>.trycloudflare.com
  ```
  Tell the user explicitly that this URL is ephemeral and will stop working when this
  session ends.
- **Local only (no public link):** do steps 1–2 only; share `http://localhost:3000` (this PC) or `http://<LAN-IP>:3000` (same network). Skip the tunnel.
- **Dev mode (hot reload, two servers):** run `npm start` in `packages/server` (API) and `npm start -- --host 0.0.0.0` in `frontend` (UI on :4200); not for public use.

## Don'ts
- Never expose the server if passwords are plaintext or `JWT_SECRET` is the placeholder (CLAUDE.md §5).
- Don't hand out a cloudflared quick-tunnel URL as the durable link — it dies with the session and isn't watchdog-managed. Use the Tailscale Funnel.
- Don't use raw router port-forwarding — only the HTTPS tunnel.
- Don't block the turn waiting on long-lived processes; the Funnel/PM2 are daemonized, and any foreground process (a quick tunnel) should be backgrounded and polled.
