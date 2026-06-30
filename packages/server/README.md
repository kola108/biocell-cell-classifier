# @biocell/server

HTTP API around [`@biocell/ml-core`](../ml-core). Teach the model (owner-only),
predict (key-gated — the route remote PCs call), save/load the model, and check health.

See [`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) §4–§6 and
[`../../CLAUDE.md`](../../CLAUDE.md) for the security rules this implements.

## Routes (all under `/v1`)

| Method | Path | Auth | Body | Returns |
|--------|------|------|------|---------|
| GET | `/health` | none | — | `{ ok, modelLoaded, classes }` |
| POST | `/teach` | owner key | multipart `image` + `label` | `{ ok, label, exampleCount }` |
| POST | `/predict` | owner or predict key | multipart `image` | `{ label, confidence, scores }` |
| POST | `/model/save` | owner key | — | `{ ok, path }` |
| POST | `/model/load` | owner key | — | `{ ok, classes }` |

Auth via `x-api-key` header. Errors are JSON: `{ error, message }` with the right status.

## Security implemented

- API-key auth on every non-health route; `/teach` + `/model/*` are owner-only.
- Upload: ≤5 MB (configurable), **MIME allowlist + magic-byte sniffing**, single file, in-memory.
- Server-generated safe filenames; examples stored under `data/` (gitignored) with a `provenance.jsonl` record per image.
- Rate limiting on `/teach` and `/predict`; `helmet` headers; CORS locked to configured origins.

## Setup

```bash
cd packages/server
npm install
cp .env.example .env      # then set OWNER_API_KEY to a long random string
```

## Run

```bash
npm start                 # loads MobileNet + saved model, then listens on PORT
```

```bash
# teach (owner)
curl -X POST http://localhost:3000/v1/teach \
  -H "x-api-key: $OWNER_API_KEY" -F image=@cell1.png -F label=healthy

# predict
curl -X POST http://localhost:3000/v1/predict \
  -H "x-api-key: $OWNER_API_KEY" -F image=@unknown.png

# persist what you've taught
curl -X POST http://localhost:3000/v1/model/save -H "x-api-key: $OWNER_API_KEY"
```

## Develop

```bash
npm run typecheck
npm test                  # supertest + fake ML service — no MobileNet/network needed
```

> Before exposing to the internet, complete the §5 gate in CLAUDE.md
> (tunnel + HTTPS, secrets in `.env`, CORS, rate limits verified).
