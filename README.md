# BioCell Analyzer

Teach an AI to recognize cell images, then classify new ones. Pure TypeScript
(Angular UI + Node API + TensorFlow.js). **Research/prototyping only — not for clinical use.**

For the design see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); for the rules see [CLAUDE.md](CLAUDE.md).

---

## 1. One-time setup

You need **Node.js 20+** installed. Then install dependencies:

```powershell
cd E:\Claude\packages\ml-core ; npm install ; npm run build
cd E:\Claude\packages\server  ; npm install
cd E:\Claude\frontend         ; npm install
```

Create the server config:

```powershell
cd E:\Claude\packages\server
copy .env.example .env
```

Open `.env` and set `JWT_SECRET` to a long random string (used to sign login tokens).

**Users** live in `packages/server/data/users.json` (gitignored — never committed). Create your own:

| Role | Can do |
|------|--------|
| `admin` | teach + save model + predict |
| `user` | predict only |

Copy `packages/server/users.example.json` → `data/users.json` and add accounts. Generate **bcrypt**
password hashes with `npm run hash-password` (see CLAUDE.md §5) — do not store plaintext passwords.

> On Windows, if `npm` is blocked in PowerShell, run once:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

---

## 2. Run it locally

Open two terminals:

```powershell
# Terminal 1 — the API (loads the model)
cd E:\Claude\packages\server
npm start                      # → http://localhost:3000

# Terminal 2 — the web UI
cd E:\Claude\frontend
npm start                      # → http://localhost:4200
```

Then open **http://localhost:4200**:

1. **Sign in** — with an admin or user account from your `data/users.json` (see *Users* above).
2. **Admins** see a *Teach* card: pick **one or more** images, type a label (e.g. `healthy`), click *Teach*; repeat per class, then *Save model*.
3. **Everyone** can *Predict*: pick **one or more** images and click *Predict* — you get a result per image.
4. **Album** (header nav): save images to your private album and browse them grouped by date. Users see only their own; admins see everyone's.
5. **Log out** from the header when done.

---

## 3. Go public (one HTTPS URL for external PCs)

For public access the **API server also serves the built web app**, so a single
tunnel exposes everything on one origin (no CORS/URL juggling).

```powershell
# 0) One time: fetch the ConvNeXt V2-Tiny ONNX backbone (~110 MB, gitignored)
cd E:\Claude\packages\server ; npm run fetch-model

# 1) Build the web app (server serves it via STATIC_DIR in .env)
cd E:\Claude\frontend ; npm run build

# 2) Start the server under PM2 (serves UI + API on :3000; auto-restarts on crash)
#    one time: npm install -g pm2 pm2-windows-startup ; pm2-startup install
cd E:\Claude\packages\server ; pm2 start ecosystem.config.cjs ; pm2 save

# 3) Expose it over HTTPS (one time: winget install Cloudflare.cloudflared)
cloudflared tunnel --url http://localhost:3000
```

> **Backbone:** the feature extractor is **ConvNeXt V2-Tiny** run on the GPU via ONNX Runtime +
> DirectML (`EMBEDDER=convnext`, the default; set `EMBEDDER=mobilenet` to fall back to pure-JS tfjs).
> The ONNX file isn't committed — `npm run fetch-model` downloads it. See `docs/ARCHITECTURE.md` §5a.
>
> The server runs under **PM2** so it survives crashes, logout, and reboot (the saved
> process list is resurrected at login). `pm2 start ecosystem.config.cjs` is durable;
> a bare `npm start` only lives as long as its shell. After a **frontend** rebuild just
> reload (files are served from disk); `pm2 restart biocell` only for **backend** changes.
> Useful: `pm2 list`, `pm2 logs biocell`, `pm2 stop biocell`. A **watchdog** scheduled task
> (`scripts/watchdog.ps1`, every 3 min) auto-recovers the server + tunnel if either drops.

`cloudflared` prints a public URL like `https://something.trycloudflare.com`.
Share **that URL** — external users open it, sign in, and use the app. The web app
auto-targets the same origin for the API, so there's nothing for them to configure.

#### Stable URL (recommended) — Tailscale Funnel

The quick‑tunnel URL above is **random and changes on every restart**. For a permanent,
free HTTPS URL that survives reboots, use **Tailscale Funnel** instead of `cloudflared`:

```powershell
# one time: winget install Tailscale.Tailscale ; then sign in (tray icon → Log in)
# enable Funnel once for your tailnet when prompted (admin console link)
tailscale funnel --bg 3000        # exposes localhost:3000; tailscale funnel status shows the URL
```

The hostname is fixed to this device + your tailnet, e.g. `https://<device>.<tailnet>.ts.net`,
and never changes. The current deployment runs at **https://desktop-hn4d5vb.tail12b2e7.ts.net**.
The Tailscale service auto‑starts on boot; you still need the **app server** running on `:3000`.

### Managing users (passwords are hashed)

`data/users.json` stores **bcrypt hashes**, not plaintext. To add or change a user:

```powershell
cd E:\Claude\packages\server
npm run hash-password -- "the-new-password"   # prints a $2a$… hash
```

Paste the hash into `data/users.json` with a `username` and `role` (`admin` or `user`),
then restart the server (`pm2 restart biocell`). Admins can teach + manage the model; users can only predict.

> ⚠️ Notes:
> - The free `trycloudflare.com` URL is **random and changes** each time you restart
>   `cloudflared`. For a **stable** hostname use **Tailscale Funnel** (above), or a *named*
>   Cloudflare Tunnel (requires a free Cloudflare account: `cloudflared login`).
> - Your PC must stay on with **both** the server (`:3000`) and the tunnel (`cloudflared`
>   or `tailscale funnel`) running.
> - Use **strong passwords** — anyone with the URL can reach the login page.

---

## API at a glance (all under `/v1`)

| Method | Path | Who | Purpose |
|--------|------|-----|---------|
| POST | `/auth/login` | anyone | exchange username/password for a token |
| GET | `/health` | anyone | status + known classes |
| POST | `/predict` | any signed-in user | classify one or more images (`images` field) → one result each |
| POST | `/teach` | admin | add one or more labeled examples (`images` + `label`) |
| POST | `/model/save` · `/model/load` | admin | persist / reload the model |
| POST | `/album` | any signed-in user | save image(s) to your album (`images`, optional `label`/`note`) |
| GET | `/album` | any signed-in user | list your images (admins: all; `?owner=` to filter) |
| GET | `/album/:id/image` | owner/admin | fetch a stored image |
| DELETE | `/album/:id` | owner/admin | delete a stored image |

Uploads use the `images` field and accept **multiple files** (up to `MAX_IMAGES_PER_REQUEST`).
Auth: send the login token as `Authorization: Bearer <token>` (the web UI does this automatically).
