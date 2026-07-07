# Context Router — where each thing lives

**Read this FIRST for any task.** Find the matching area below, open **only** those files (+ the linked
`ARCHITECTURE.md` §), then work. Don't scan the whole repo. If an area is missing/stale, fix this file in the
same change. Paths are from repo root `E:\Claude`. FE = `frontend/src/app`, BE = `packages/server/src`,
ML = `packages/ml-core/src`.

Cross-cutting rules (skim once): `CLAUDE.md` (guardrails), `docs/ARCHITECTURE.md` (backend/system),
`docs/FRONTEND_ARCHITECTURE.md` (Angular conventions). Scaffolding skills: **add-api-route** (new BE endpoint),
**add-frontend-entity** (new FE store/entity).

---

## Backbone map
- **Backend**: `BE/app.ts` = all routes (the spine) → services (`*-service.ts`) → data. `BE/server.ts` = bootstrap/DI. `BE/config.ts` = env. `BE/ml.ts` = MlService interface, `BE/ml-service.ts` = impl.
- **Frontend**: one signal store per entity in `FE/core/data-access/<entity>/<entity>.store.ts`; smart containers in `FE/features/**`; dumb components in `FE/shared/ui/**`; all HTTP via `FE/core/http/api-client.service.ts`; DTOs in `FE/core/http/api.types.ts`.
- **DTOs/enums**: BE `BE/classes.ts` (CONDITIONS, NUCLEAR_CLASSES, systems/magnifications); FE `FE/core/http/api.types.ts`. Keep in sync.

---

## Areas

### Auth / login / JWT / roles
- BE: `auth-service.ts`, `auth.ts`, `user-service.ts`, `users.ts`; middleware `requireAuth`/`requireRole` in `app.ts`.
- FE: `core/data-access/auth/auth.store.ts`, `features/auth/login.container.*`, `shared/ui/login-form/*`, `core/http/auth.interceptor.ts` (attaches token + 401→sessionExpired), `core/auth/{auth,guest}.guard.ts`.
- Docs: ARCHITECTURE §5 gate; CLAUDE.md §5.

### Album / probes (CRUD, images, marking)
- BE: `album-service.ts` (AlbumTest model + all persistence), routes in `app.ts` (`/v1/album…`), `upload.ts` (multer/validation).
- FE: `core/data-access/album/album.store.ts`, `features/album/album.container.*`, `shared/ui/test-card/*`, `shared/ui/test-form/*`, `shared/ui/album-groups/*`, `shared/ui/image-viewer/*`, `shared/ui/camera-capture/*`.
- Docs: ARCHITECTURE §3, §4. Uploads: CLAUDE.md §4.

### Verification (Phase 1 — good/bad quality gate)
- BE: `ml-service.ts` (`classifier`), `classes.ts` (`labelFor` = system×mag×verdict), `app.ts` `/teach` `/predict` `/album/:id/analyze`.
- FE: `test-form` (mark good/bad + Teach), `shared/ui/statistics/*`, `shared/ui/score-bars/*`.
- Docs: ARCHITECTURE §1A Phase 1, §2.

### Diagnosis (Phase 2 — conditions)
- BE: `ml-service.ts` (`diagnosis`), `app.ts` `/album/:id/diagnose` + `/diagnose/teach`, `album-service.ts` (`diagnoses` per-probe override).
- FE: `shared/ui/diagnosis-equalizer/*`, `shared/ui/score-equalizer/*`, `album.store.ts` (`diagnose`, `setDiagnoses`, `teachDiagnosis`).
- Docs: ARCHITECTURE §1A Phase 2.

### CNAV — Cells Nuclear Activity (active/passive nuclei)
- BE: `ml-service.ts` (`nuclear`), `album-service.ts` (`nuclearPairs`, `nuclearWeights`), `app.ts` nuclear routes, `classes.ts` NUCLEAR_CLASSES.
- FE: `shared/ui/nuclear-position/*` (frame picker), CNAV block in `test-form`, `shared/util/extract-frames.ts` (video→frames), `shared/util/transcode-video.ts` (WMV→MP4 ffmpeg.wasm), `shared/util/merge-pair.ts` (red/green overlay), `shared/util/biological-age.ts`.
- Docs: ARCHITECTURE §4B.

### Report + PDF (per probe)
- BE: `album-service.ts` (`ProbeReport`, `setReport`), `app.ts` `/album/:id/report` (save) + `/report/generate` (run models, charge 100), `diagnosis-scoring.ts`.
- FE: `shared/ui/report/*`, `shared/util/derive-report.ts` (defaults from probe), `shared/util/report-pdf.ts` (pdfmake), `album.store.ts` (`saveReport`, generate).
- Docs: ARCHITECTURE §4C.

### Physiology dependencies + 3-way scoring engine
- BE: `physiology.ts` (edges config + medical defaults + area→condition map), `diagnosis-scoring.ts` (combine image>physiology>questionnaire), `app.ts` `/v1/physiology` (admin GET/PUT). Applied in `/report/generate`.
- FE: `core/data-access/physiology/physiology.store.ts`, `features/physiology/*` (admin tab, editable grid).
- Docs: ARCHITECTURE §4D.

### AI Observations (Claude narrative layer)
- BE: `ai-observation.ts`, `ai-observation-service.ts`, `app.ts` AI routes; stored on `AlbumTest.aiObservations`.
- FE: `shared/ui/ai-observations/*`, `album.store.ts` (generate/observations).
- Docs: ARCHITECTURE §4E.

### Cytomorphology etalons (admin reference params)
- BE: `cytomorphology-service.ts`, routes in `app.ts`.
- FE: `core/data-access/cytomorphology/*`, `features/cytomorphology/*`.
- Docs: `docs/CYTOMORPHOLOGY_REFERENCE.md`, `…_PARAMETER_TAXONOMY.md`, `…_DIFFERENTIATORS.md`.

### Questionnaire (structured patient intake)
- BE: `album-service.ts` (`Questionnaire` shape), `app.ts` `QuestionnaireSchema` + `/questionnaire`.
- FE: `shared/ui/questionnaire/*`, `shared/constants/questionnaire.constants.ts` (areas/severities/gender gates). Feeds scoring via `diagnosis-scoring.ts` area→condition map.
- Docs: ARCHITECTURE §4 (questionnaire row).

### Credits + ledger
- BE: `credit-ledger-service.ts` (audit log), `user-service.ts` (`credits`), charge points in `app.ts` (diagnose/nuclear/report), `/v1/credits/ledger`.
- FE: `core/data-access/credits/credits.store.ts`, `features/credits/*`, `shared/ui/credit-history/*`, cost consts in `shared/constants/app.constants.ts`.

### Communication (chat + diagnosis-permission requests)
- BE: `communication-service.ts`, routes in `app.ts`.
- FE: `core/data-access/communication/communication.store.ts`, `features/communication/*`.
- Docs: ARCHITECTURE §4A.

### Users admin
- BE: `user-service.ts`, `users.ts`, `app.ts` `/v1/users` (adminOnly); `npm run hash-password` = `scripts/hash-password.ts`.
- FE: `core/data-access/users/users.store.ts`, `features/users/*`, `shared/ui/{user-form,user-list}/*`.

### ML backbone / embedders (ConvNeXt/MobileNet, KNN)
- ML: `classifier.ts` (KNN + save/load), `mobilenet-embedder.ts`, `onnx-convnext-embedder.ts` (ONNX+DirectML), `image-ops.ts` (`decodeForModel` grayscale/resize), `types.ts` (`Embedder`), `index.ts`.
- BE: `ml-service.ts` (rebuild-from-provenance + model cache), `config.ts` `EMBEDDER`/`CONVNEXT_ONNX_PATH`, `models/` (gitignored, `npm run fetch-model`).
- Docs: ARCHITECTURE §5, §5a; CLAUDE.md §2. **Switching backbone ⇒ wipe + re-teach.**

### i18n (en/ru/uk/pl)
- FE: `core/i18n/translations.ts` (all keys ×4 locales), `core/i18n/translate.pipe.ts` (`| t`), `core/i18n/i18n.store.ts`, `shared/ui/language-switcher/*`.
- Rule: no hardcoded user-facing text; add keys to all 4 locales. CLAUDE.md §7a.

### Shell / nav / tabs / routing
- FE: `features/main/main.container.*` (tabs: album/communication/statistics/learning/credits/physiology/cytomorphology), `app.ts`+`app.html`+`app.routes.ts`, `shared/ui/settings-menu/*`.

### Theme
- FE: `features/theme/*`, `shared/ui/theme-toggle/*`, `frontend/src/index.html` (pre-boot theme init), `frontend/src/styles.scss` (`:root` light + `[data-theme=dark]`).

### Branding / favicon / link-preview
- FE: `frontend/public/favicon.svg` + `*.png` + `og-image.png` + `favicon.ico`, `frontend/src/index.html` (`<link rel=icon>` + OG/Twitter meta).

### Config / env / process / logging
- BE: `config.ts` (zod env), `.env` (gitignored) / `.env.example`, `server.ts` (graceful shutdown, DI), `logger.ts` (JSON logs — never `console.*`). CLAUDE.md §3a.

### Serving publicly / ops (Tailscale Funnel, PM2, watchdog)
- `.claude/skills/serve-public/SKILL.md`, `.claude/skills/stop-public/SKILL.md`, `scripts/watchdog.ps1`, `packages/server/ecosystem.config.cjs`. Stable URL `https://desktop-hn4d5vb.tail12b2e7.ts.net`. Verify Funnel via **external** DNS (see serve-public §Verify).

### Global styles
- FE: `frontend/src/styles.scss` (all component styles live here — no inline `styles`).

---

## How to route (procedure)
1. Match the request to one or more **Areas** above.
2. Open only the listed files + the linked `ARCHITECTURE.md` §. Read the store/service first (logic), then the component/route.
3. New endpoint → **add-api-route** skill. New entity/store → **add-frontend-entity** skill.
4. If the change adds/moves a feature, update this router + `ARCHITECTURE.md` in the same change.
