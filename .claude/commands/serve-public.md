---
description: Launch the BioCell app (web UI + API on one origin) and expose it publicly over a durable Tailscale Funnel; report the stable public link.
---

Use the **serve-public** skill to launch the BioCell Analyzer and create public (internet) access.

Follow the skill exactly:
1. Check the §5 security gate and that Tailscale (signed in, Funnel enabled), PM2, and the ConvNeXt model are present.
2. Build the frontend, start the API server (serves UI + API on :3000) under **PM2** (`pm2 start ecosystem.config.cjs ; pm2 save`), and verify `/v1/health`.
3. Expose it with the durable **Tailscale Funnel** (`tailscale funnel --bg 3000`) — it runs in the `tailscaled` service, so it survives the session, logout, and reboot. The host is stable: `https://desktop-hn4d5vb.tail12b2e7.ts.net`.
4. Verify `/v1/health` and the SPA load over the public URL, **arm the watchdog** (`schtasks /Change /TN "BioCell Watchdog" /ENABLE`), then report the stable link + login reminder + the "keep the PC on / first request after idle may take ~30 s" caveats.

Do **not** use a cloudflared quick tunnel as the durable link — it dies with the session, hands out an ephemeral `trycloudflare.com` URL, and is not watchdog-managed. It's only a throwaway variant for one-off sharing.

If the user passed an argument, treat it as a mode hint: `local` → do the local-only variant (no tunnel); `dev` → the two-server hot-reload variant. Otherwise do the full public launch.
