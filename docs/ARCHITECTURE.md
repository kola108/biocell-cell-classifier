# BioCell Analyzer — Architecture

> AI system that learns to classify photos of biological cells from labeled examples,
> then predicts results for new images. Pure TypeScript stack.

Status: **Draft for approval** · Last updated: 2026-06-21

---

## 1. Goal

A "teach-and-test" image classifier:

1. **Teach** — user submits images, each tagged with a known result (label).
2. **Learn** — the system builds/updates a model from those labeled examples.
3. **Save** — the learned model persists to disk (teach once, reuse across restarts).
4. **Predict** — user submits a new, unlabeled image and gets back a predicted label + confidence.
5. **Serve** — predictions are available over an HTTP API so other PCs (via the web) can use it.

This is **supervised image classification**.

## 1A. Intended workflow — two phases (verification → diagnosis)

A probe (one patient sample) is a set of microscope images at two magnifications:
**200X (1–4 images)** and **400X (1–4 images)** — each image is a different field of
the same sample. The product runs in two sequential phases, each backed by the
model that learned from the admin's labeled examples.

### Phase 1 — Probe verification (quality gate) — **implemented**

Decide whether the loaded images are usable for analysis at all. The model
classifies **each image, one by one**, as **good** or **bad**, *scoped to its known
context* (the probe's `system` + the image's magnification — see §"per-image classes").
Classification is reported with confidence, e.g. `image1 200x → Good 63% / Bad 37%`
⇒ image1 is good.

- If **every** image (all 200X and all 400X) is good ⇒ the probe **passes** and is
  ready for Phase 2.
- If **any** image is bad ⇒ the probe **fails**; the user re-shoots/re-uploads just
  that image (e.g. "200x #1 good, #2 good, 400x #3 **bad**, #4 good" → reload #3).

This is exactly the per-image good/bad marking, analysis (per-image, auto-marking),
and the derived probe verdict already built (any bad → Bad; all good → Good).

### Phase 2 — Diagnosis — **planned (not yet built)**

Once a probe is verified (all images good), evaluate the **whole probe** (all its
200X + 400X images together) against a small set of **static diagnostic classes**:

1. Healthy
2. Blood-system disease
3. Respiratory-system disease
4. … (more added over time)

The model returns a **per-probe fit score per class** — how strongly the patient's
cells resemble the admin-taught examples of each condition — e.g.
`Healthy 40% · Blood 60% · Respiratory 85%`. (Scores are independent fit measures,
not a probability distribution that sums to 100%.) An admin can **teach** the model
that a given probe (its 200X + 400X images) exhibits a condition at some confidence,
e.g. "this probe = Respiratory-system disease".

**Design notes for Phase 2 (to flesh out before building):**
- It's a **separate evaluation** from Phase 1: Phase 1 = per-image good/bad quality;
  Phase 2 = per-probe diagnosis. Likely a **second classifier / class-set**, kept
  distinct from the verification classes so the two don't pollute each other.
- Diagnosis aggregates **multiple images** (200X + 400X) into one probe-level verdict
  (e.g. max/mean fit across the probe's good images, per class).
- Diagnostic classes are **fixed/curated** (hard-coded list), unlike the verification
  good/bad which is purely a quality call.
- **No clinical claims** (Golden Rule §0): Phase 2 output stays a research estimate
  with the accuracy caveat visible.

## 2. Core ML strategy: transfer learning

We do **not** train a vision model from scratch (needs huge datasets + heavy GPU). Instead:

```
image ──▶ MobileNet (frozen, pre-trained) ──▶ feature vector ──▶ our classifier head ──▶ label + confidence
              ^ does the hard "understanding"        ^ small, trained on the user's data
```

- **MobileNet** is the frozen feature extractor (runs via `@tensorflow-models/mobilenet`).
- Only the small **head** learns from the user's cell images.
- Consequence: training is cheap (seconds, tens of images per class), and **CPU is sufficient to start** — this is what unblocks us from the Windows/GPU issue (see §5).

Two head implementations, staged:

| Stage | Head | Why |
|-------|------|-----|
| **A (first)** | KNN classifier (`@tensorflow-models/knn-classifier`) | No training loop; add/remove examples live; instant. Fastest path to a working loop. |
| **B (later)** | Dense softmax head (`tf.sequential`) | Real trained weights, saveable as a model file, better accuracy at scale. |

## 3. System shape

```
┌─────────────────────────┐         HTTPS          ┌──────────────────────────────────────┐
│  Angular frontend        │  ───── image ────────▶ │  Node API server (the user's PC)       │
│  (runs in any browser)   │  ◀──── result ──────── │                                        │
│  - Teach: image + label  │                        │  Express/Fastify                       │
│  - Test:  image → result │                        │    ├─ /teach    (add labeled example)  │
└─────────────────────────┘                         │    ├─ /train    (fit head, stage B)    │
                                                     │    ├─ /predict  (image → label)        │
                                                     │    ├─ /model    (save / load / status) │
                                                     │                                        │
                                                     │  ML core (TypeScript)                  │
                                                     │    MobileNet (frozen) + head           │
                                                     │                                        │
                                                     │  Storage                               │
                                                     │    ./data/model/   (saved model)       │
                                                     │    ./data/examples/(labeled images)    │
                                                     └──────────────────────────────────────┘
```

### Suggested repository layout

```
E:\Claude
├─ docs/
│  └─ ARCHITECTURE.md          (this file)
├─ CLAUDE.md                   (project guardrails / rules — read before coding)
├─ packages/
│  ├─ ml-core/                 (framework-agnostic TS: load MobileNet, embed, head, save/load)
│  └─ server/                  (HTTP API; depends on ml-core)
├─ frontend/                   (Angular app — added after backend works)
└─ data/                       (gitignored: examples + saved model; never committed)
```

`ml-core` is deliberately separate from `server` so the ML logic is testable in isolation and the transport layer can change without touching the model.

## 4. API contract (v1)

Auth: bearer JWT. Public routes: `/health`, `/auth/login`. Teach + model routes require the **admin** role; predict + album require any signed-in user. Uploads use the `images` field and accept **one or more** files (≤ `MAX_IMAGES_PER_REQUEST`).

**Grayscale (two layers, both 3-channel R=G=B so MobileNet still gets RGB):**
- *Model* — `decodeForModel` in `ml-core` (the one preprocessing seam used by `embed()`) grayscales before resize, so **the model only ever learns/infers on grey** — teach, predict, teach-from-test, and replays of old colour data all key on luminance, never hue. This is the authoritative guarantee; it's idempotent.
- *Storage* — `grayscaleImages` middleware grayscales every upload at the HTTP boundary (after magic-byte validation, via `toGrayscale`), so what's written to `./data/` and shown in previews is also grey. Colour is not retained on disk.

Switching grayscale on/off changes the embedding space, so any existing model must be **re-taught**.

| Method | Path | Who | Body | Returns |
|--------|------|-----|------|---------|
| POST | `/auth/login` | public | `{ username, password }` | `{ token, user:{username,role} }` |
| GET | `/auth/me` | any | — | `{ user }` |
| GET | `/health` | public | — | `{ ok, modelLoaded, classes }` |
| POST | `/teach` | admin | multipart: `images[]`, `label` | `{ ok, label, added, exampleCount }` |
| POST | `/predict` | any | multipart: `images[]` | `{ results: [{label,confidence,scores}, …] }` |
| POST | `/model/save` · `/model/load` | admin | — | `{ ok, … }` |
| POST | `/album` | any | multipart: `images[]`, `title`, `description?`, `acceptable?` (admin), `magnification?` (200x/400x) | `{ test }` |
| GET | `/album` | any | `?owner=` (admin only) | `{ tests: AlbumTest[] }` (user→own; admin→all) |
| GET | `/album/:testId/images/:imageId` | owner/admin | — | image bytes |
| PATCH | `/album/:testId` | owner/admin | `{ title?, description?, acceptable? (admin), magnification? }` | `{ test }` |
| DELETE | `/album/:testId` | owner/admin | — | `{ ok }` |
| POST | `/album/:testId/analyze` | owner/admin | — | `{ results: [{label,confidence,scores}, …] }` |
| POST | `/album/:testId/teach` | admin | — | `{ ok, label, added }` (label = `<magnification> · <Good\|Bad> images`) |
| GET | `/users` | admin | — | `{ users: [{username,role}, …] }` |
| POST | `/users` | admin | `{ username, password, role, credits? }` | `{ user }` · 409 if username taken |
| PATCH | `/users/:username` | admin | `{ password?, role?, credits? }` | `{ user }` · 404 if unknown |
| DELETE | `/users/:username` | admin | — | `{ ok }` · 400 self-delete, 404 unknown |
| GET | `/credits/ledger` | admin | `?username=` (optional filter) | `{ entries: CreditEntry[] }` (newest first) |
| GET | `/conversations` | admin | — | `{ conversations: ConversationSummary[] }` |
| GET | `/messages` | any | `?user=` (admin; required) | `{ messages: ChatMessage[] }` (user→own thread) |
| POST | `/messages` | any | multipart: `body`, `user?` (admin target), `images?` (one optional attachment) | `{ message }` |
| GET | `/messages/:messageId/image` | admin/owner | — | image bytes |
| POST | `/permission-requests` | owner | `{ testId }` | `{ message }` (a `request` message) |
| POST | `/permission-requests/:requestId/resolve` | admin | `{ approve }` | `{ message }` (approval sets the probe's `diagnosisAllowed`) |
| PATCH | `/album/:testId/diagnoses` | admin | `{ diagnoses: { [condition]: 0..1 } }` | `{ test }` (unknown conditions dropped) |
| PUT | `/album/:testId/questionnaire` | owner/admin | `{ sex, age?, operations[], injuries[], pastDiseases[], chronicDiseases[], complaints[], badHabits[], qualityOfPregnancy[], single{}, notes?, consent: true }` | `{ test }` (GDPR consent mandatory; `age` 0–120 or null; `notes` free text ≤2000) |
| PATCH | `/album/:testId/notes` | admin | `{ notes: string }` (max 4000 chars) | `{ test }` (display-only specialist notes) |
| PUT | `/album/:testId/report` | admin | `{ patientName, sex?, age?, diseases[{condition,percent}], nucleiActivePercent?, biologicalAge?, notes }` | `{ test }` (finalized report; percents 0–100; users view read-only) |
| POST | `/album/:testId/report/generate` | owner/admin | — | `{ test }` (runs diagnose + nuclear, charges `DIAGNOSE_COST` for non-admins, saves the report; 409 if unverified) |
| POST | `/album/:testId/ai-analyze` | admin only | — | `{ test }` (§4E: standalone Claude narrative — cytology is a vision comparison against cytomorphology etalons, nuclear/pH/questionnaire read live numbers — no report required; free; same verification gate as `/diagnose`; 503 if no API key configured) |
| GET | `/physiology` | admin | — | `{ edges }` (global physiology dependency graph) |
| PUT | `/physiology` | admin | `{ edges: [{from,to,weight 0..1}] }` | `{ edges }` (replaces the graph; self/dup/zero dropped) |
| GET | `/cytomorphology-params` | admin | — | `{ params: [{id,name,description,ext,createdAt}] }` (§4E etalon parameters, metadata only) |
| POST | `/cytomorphology-params` | admin | multipart: `name`, `description?`, `images` ×1 | `{ param }` (201; description optional free text ≤1000 chars; exactly one reference image, magic-byte validated, grayscaled at ingestion) |
| PATCH | `/cytomorphology-params/:paramId` | admin | multipart: `name?`, `description?`, `images` ×0..1 | `{ param }` (edits any subset — name/description/image; omitted fields keep their current value; 404 for an unknown id) |
| DELETE | `/cytomorphology-params/:paramId` | admin | — | `{ ok }` |
| GET | `/cytomorphology-params/:paramId/image` | admin | — | reference image bytes |
| POST | `/album/:testId/nuclear-pairs` | owner/admin | multipart `images` ×2 (left, right) | `{ test }` (exactly two frames) |
| DELETE | `/album/:testId/nuclear-pairs/:pairId` | owner/admin | — | `{ test }` |
| GET | `/album/:testId/nuclear-images/:imageId` | owner/admin | — | frame bytes |
| POST | `/album/:testId/nuclear/analyze` | owner/admin | — | `{ result, pairs }` (non-admins pay `NUCLEAR_COST`) |
| POST | `/album/:testId/nuclear/teach` | admin | `{ values: { active/passive: 0..1 } }` | `{ ok, taught, classes }` |

**Users** = admin-only account administration. Credentials live in `data/users.json` (gitignored); a shared
`UserService` is the single source of truth so login and the admin CRUD stay consistent without a restart. Passwords are
**bcrypt**-hashed (cost 12) on create/update; the API never returns a hash. An admin cannot delete their own account.

**Credit ledger.** A `CreditLedgerService` (append-only JSON at `data/credit-ledger.json`) records every credit
movement: spends (`diagnose` −`DIAGNOSE_COST`, `nuclear` −`NUCLEAR_COST`, recorded by the routes right after they
debit the user) and admin grants (`admin_create` on user creation with starting credits, `admin_adjust` when a
PATCH changes the balance — delta = new − old). Each `CreditEntry` is `{ id, at, username, delta, balanceAfter,
reason, by }`. The admin-only **Credits** tab (`CreditsStore` → `GET /credits/ledger`, optional `?username=`)
renders it newest-first as a table (when / user / reason / signed change / balance / by) — an audit trail of who
spent what and where points came from.

**Album** = per-user collection of **tests**. A *test* groups one or more images with a title + description:
`AlbumTest = { id, owner, title, description, acceptable, magnification, taughtAt, createdAt, updatedAt, images: [{ id, ext, bytes }] }`.
Image bytes live under `data/albums/<owner>/<testId>/<imageId>.<ext>`; test metadata in `tests.jsonl`. **Analyze** predicts
over all of a test's images.

**`taughtAt`** records when a test was last taught to the model (null = never); teach-from-test stamps it, and admin
cards show a "Taught" mark when set. Because changing what would be trained invalidates that mark, it is reset to null
whenever the image set changes (add/remove image) or the class would change (the `acceptable` verdict or `magnification` flips).

**Classification classes (4).** Two test fields combine into the training label:
- **`acceptable` (admin-only)** — the good/bad verdict; only admins set it (create or PATCH; ignored/stripped for non-admins).
- **`magnification`** — `200x` or `400x`, a factual property any owner sets (defaults to `200x`). Mixing magnifications in one class hurt accuracy, so they're split.

**teach-from-test** (admin) labels a test's images `<magnification> · <Good|Bad> images` — giving the four classes
`200x · Good images`, `200x · Bad images`, `400x · Good images`, `400x · Bad images` (`labelFor` in `classes.ts`). Access control: users see/fetch/edit/delete only their own; admins see all. testId/imageId
validated as UUIDs (no path traversal); usernames sanitized into path segments.

All responses JSON. Errors use proper HTTP status + `{ error, message }`.

### 4A. Communication & diagnosis-permission requests

A lightweight messaging layer lets the **admin and users talk** and share images. A *user* only ever
converses with the admin; the *admin* converses with many users, so the **conversation key is always the
non-admin participant's username** — both sides' messages carry that `user`. Messages live in a file-backed
`CommunicationService` (`data/messages/messages.jsonl`; image attachments under `data/messages/attachments/`,
served only through the auth-checked image route — never the raw directory). Chat image uploads reuse the
§4 upload validation (size + magic-byte sniff) but are **not** grayscaled (they're for human discussion, not
the model). The frontend `CommunicationStore` drives one Communication tab (admins get a conversation list +
a pending-request badge; users get their single thread) and polls so new messages appear live.

A `ChatMessage` is either `kind:'text'` or `kind:'request'`. A **permission request** is how a user asks the
admin to **unlock diagnosis on a probe whose images aren't all verified good** (e.g. the model marked them bad
but the user still wants a Phase-2 estimate). It appears in the conversation timeline with a **View probe images**
link that deep-links the admin straight to that probe's editor (via the signal-driven tab navigation) to inspect
the images first; the admin then approves or denies it inline. **Approval sets `AlbumTest.diagnosisAllowed = true`** on that probe, which both the diagnose
route and the test-card's Diagnose gate honor (`diagnosable = all-images-good || diagnosisAllowed`); diagnosis
then runs over all the probe's images. Denial leaves it locked. This is the one sanctioned way to bypass the
verification gate, and it's always an explicit admin decision — never automatic.

**Diagnosis equalizer = Phase-2 teaching.** A probe carries `AlbumTest.diagnoses` — a `{ condition → fit 0..1 }`
map the admin edits via a collapsible **equalizer** in the probe editor (one slider per condition). Saving it
always stores the map (UI memory) and, **when the probe is verified good** (Phase 1 passed — every image marked
good), **teaches the shared diagnosis classifier** from *all* the probe's images: each condition with fit > 0 is
taught `round(fit × DIAGNOSIS_WEIGHT_STEPS)` times, so a higher slider pulls KNN votes harder (proportional
weighting). `PATCH /album/:id/diagnoses` returns `{ test, verified, taught }`. `/diagnose` then scores **any**
probe against this trained model (max-fit per condition across its images) — it never echoes a probe's own stored
numbers. So Phase 2 mirrors Phase 1: admins teach (here, from verified probes weighted by the equalizer), users
diagnose against what's been learned (gated by credits + verification). §0 "no clinical claims" still holds.

**Patient questionnaire (structured).** A probe may carry `AlbumTest.questionnaire` — a **structured** form
(replaced the old free-text one). Mandatory: **sex** + **GDPR consent** (only `true` is accepted); sex gates the
gender-specific items. Repeatable sections are arrays of `{year?, area, severity}` — operations, injuries, past
diseases, chronic diseases, complaints — plus bad habits (`{type, frequency}`) and quality-of-pregnancy (levels).
Single-choice answers (diuresis, stool, sleep, skin, allergy, the gendered items, …) live in `single` keyed by a
stable item key with a constrained value. The vocabulary + render config live in
`shared/constants/questionnaire.constants.ts`; the component is config-driven (add/remove rows, gating, prunes
hidden answers on save). **Area keys are stable identifiers chosen to map onto diagnosis conditions** — that
mapping drives Phase 2 (questionnaire → diagnosis scoring): a tunable weight table turns answers into per-condition
contributions, blended with the image score (default 70/30). Old free-text questionnaires (no `sex`) migrate to
`null`. All labels are translated (`q.*`, en/ru/uk/pl). **Phase 1 = stored + shown; not yet scored.**

> **The cell images are the primary signal; the questionnaire is an optional adjustment.** Diagnosis works on
> images alone — `/diagnose` reads only the probe's images and never requires a questionnaire (today most probes
> have none and diagnose normally). When Phase 2 wiring lands, the questionnaire must only **nudge** the image
> result via the weighted blend, never replace or require it: with no questionnaire (or an empty one) the
> questionnaire contribution is zero and the score stays **100% image-based** (the blend collapses to images).

**Specialist notes (admin commentary).** A probe carries `AlbumTest.notes` — a free-text string the **admin**
writes in the probe editor (a plain textarea, saved via `PATCH /album/:id/notes`, gated `requireRole('admin')`).
It's **display-only**: shown read-only (disabled textarea) to the owning user so a specialist can leave context on
the probe, and **never read by any model path** — verify, diagnose, and nuclear all ignore it, so it cannot affect
any classification or score. New probes start with `notes: ''`; like the other admin sub-resources it persists
immediately in edit mode and is staged + applied after creation in create mode (the create flow skips the call for
non-admins / blank notes). Labels are translated (`notes.*`, en/ru/uk/pl).

### 4B. Cells Nuclear Activity (CNAV) — Phase 3

A **third** classifier (`nuclear` in `ml-service`, classes `Active nuclei` / `Passive nuclei`) scores how much a
probe's nuclei are moving. The flow, all for any user:

1. **Video → frames, in the browser.** "Load video" picks a short clip; `extractFrames` (HTMLVideo +
   canvas seeking, ~8 fps) decodes it to frame blobs **client-side** — the video is never uploaded or stored.
   Formats the browser's `<video>` can't decode (WMV/VC-1, AVI, FLV, …) are first transcoded to MP4 (H.264)
   **in the browser** by `transcode-video.ts` via **ffmpeg.wasm** (single-thread core, so no SharedArrayBuffer /
   COOP-COEP), then frame-stepped — still no upload. The ~32 MB wasm core is lazy-loaded only on first use and
   served same-origin from `/ffmpeg` (vendored out of `node_modules` at build by `scripts/copy-ffmpeg-core.mjs`;
   the worker is the ESM worker bundled with esbuild — the shipped UMD worker can't dynamic-import the core from a
   module worker). The `accept` filter and `needsTranscode()` (by extension + non-native MIME) decide when to convert.
   CSP additions for this: `script-src 'wasm-unsafe-eval' blob:`, `connect-src blob:`, `worker-src 'self' blob:`.
2. **Choose-position slideshow** (`NuclearPositionComponent`): step through frames (arrows / scrubber / keyboard),
   **Mark left** (max-left position) and **Mark right** (max-right), then **Save**. Only the two marked frames are
   uploaded as a **pair** (`POST .../nuclear-pairs`, grayscaled like every stored image). A probe holds several
   pairs in `AlbumTest.nuclearPairs` (`{ id, left, right, createdAt, result }`); frame bytes live in the test dir.
3. **Highlighted red/green difference overlay** (`mergePair` in `shared/util`): each pair is shown not as two
   thumbnails but as a single composite. Per pixel, with `base = (left + right) / 2` and `raw = left − right`:
   `|raw| ≤ NOISE_FLOOR` → a **dimmed gray** context (`base × CONTEXT_DIM`, suppresses sensor noise); otherwise a
   **highlight** — `signal = (|raw| − NOISE_FLOOR) × DIFF_GAIN` lifts the leading channel toward white-hot while the
   other two are pushed down, so a moved nucleus glows a vivid **red** where it led on the left and **green** where
   it led on the right. (A plain channel stack read as yellow everywhere because brightfield backgrounds are bright
   in both frames — the threshold + dimmed context + saturated highlight make only the real motion pop.) The
   composite is built once per pair on a canvas → PNG blob URL (revoked when the pair is
   removed). Clicking it opens the shared `ImageViewerComponent` lightbox with **zoom + brightness** (no good/bad
   mark buttons there); right after **Save** in the slideshow the just-added pair's overlay opens there
   automatically, so the merge is seen immediately.
4. **Analyze** (`POST .../nuclear/analyze`) scores every pair's two frames as active vs passive, stores each pair's
   `result` and returns a run-level `{ result, pairs }`. Free for admins; non-admins pay **`NUCLEAR_COST` (10)**.
   The trigger is a **chart icon on the probe card** (shown only when the probe has ≥1 CNAV pair), not a button
   inside the editor. Like Diagnose, it goes through the styled confirm popup, which states the credit cost up front
   for non-admins (all confirm messages are localized via `confirm.*` i18n keys).
5. **Teach** (admin) mirrors the diagnosis equalizer — reused with the two nuclear classes in **paired mode**: a
   single slider sets active %, passive is its complement (100 − active), and **Save values** trains the nuclear
   model from *all* the probe's pair frames, weighted `round(weight × DIAGNOSIS_WEIGHT_STEPS)`. Persisted/rebuilt
   from the `_nuclear` provenance store like the others. The chosen weights are also saved on the probe
   (`AlbumTest.nuclearWeights`, set by the teach route) so the equalizer **reseeds to the saved value on reopen** —
   exactly like per-probe `diagnoses`.

6. **Biological age (estimate).** The run-level analysis modal also reports an estimated **biological age** derived
   from the measured electro-active-nuclei share (the `Active nuclei` fraction). `biologicalAgeFromActivity`
   (`shared/util/biological-age.ts`) inverts a digitised population reference curve (ПЭОЯ % vs age) on its
   **descending/aging branch** — activity peaks (~76% near age 21) then falls with age, so the measured value maps
   to the age whose population average matches it (clamped to the peak age above the peak, to the oldest sample
   below it). Exposed as the store computed `nuclearBiologicalAge`. It is an **estimate from a reference curve, not a
   diagnosis** (§0) — shown with that caveat (`cnav.biologicalAge*` i18n keys, all four locales).

The CNAV section is the **third row** of the probe editor (after the 200X / 400X groups). §0 caveat still applies.

### 4C. Per-probe report (PDF)

Each probe can produce a **report** — viewable read-only by users, fully editable by admins, and downloadable as
a **PDF** (`pdfmake`, lazy-loaded; the CJS build's `default` export is the pdfMake object / the vfs font map).
Four sections, localized to the active language: **1) General** — patient name (the probe title) + age (from the
questionnaire); **2) Disease matches** — conditions from `diagnoses` with value > 0% (name + %), `Healthy` always
hidden; **3) Biophysics** — electro-active nuclei % (mean of analyzed CNAV pairs) and the biological age it implies
(`biological-age` reference curve), omitted if not analyzed; **4) Specialist notes** (`notes`).

Generating **runs the models**: `POST /v1/album/:testId/report/generate` requires a verified (or admin-unlocked)
probe, runs diagnosis (hand-set `diagnoses` win, else the model over the good images) **and** nuclear electro-activity
(mean Active% across pairs → biological age), then **charges the report fee once** (`DIAGNOSE_COST`, non-admins only;
admins free) — recorded in the credit ledger as `report` — and saves the computed `ProbeReport` on `AlbumTest.report`.
The card report action opens the saved report for free; with no report yet it asks to generate (a confirm showing the
cost). Admins may still override any value and re-save via `PUT /v1/album/:testId/report`; **Re-run models** in the
preview regenerates (charges again). Section 1 also shows **sex** (from the questionnaire). The action is **gated**
until the questionnaire **age** is filled (§0 caveat — never a clinical/diagnostic result).

### 4D. Physiology dependencies + 3-way scoring engine

Report classification combines **three signals, priority image > physiology > questionnaire**
(`diagnosis-scoring.ts`): `final(B) = clamp01( image(B) + physiology(B) + questionnaire(B) )`.
- **image** — the per-condition diagnosis scores (the primary signal; admin hand-set `diagnoses` win, else the model).
- **physiology** (strong) — an admin-only, global, directed weighted dependency graph among the conditions
  (`physiology.ts`, persisted to `data/physiology.json`, seeded with medical inter-system defaults: hepatobiliary–
  pancreatic–GI, cardiorenal/cardiopulmonary/cerebral, the thyroid–reproductive–breast hormonal axis, allergy/airway,
  benign→malignant). B is raised by its single strongest driver `max over edges A→B of image(A) × weight`. Edited in
  the admin-only **Physiology** tab (`GET`/`PUT /v1/physiology`); **users never see it**.
- **questionnaire** (medium) — reported areas (operations/injuries/past & chronic diseases/complaints) map to
  conditions (`AREA_TO_CONDITION`) and add a severity-scaled, capped boost; empty until the patient fills it.

The engine runs inside `report/generate`, so the report (the classification users see) reflects all three.

### 4E. AI Analyze — standalone Claude narrative layer

A short, non-diagnostic written narrative generated by the Claude API (`@anthropic-ai/sdk`),
triggered by its own **"AI analyze" card action** (a chart-style icon on the probe card, admin-only
for now) — **independent of the saved report**: it reads the probe's *live* diagnosis/nuclear
numbers directly, the same way `report/generate` does, rather than depending on a previously-saved
`AlbumTest.report`. It does **not** replace or re-derive anything the local classifiers compute — it
interprets numbers those classifiers already produced. This keeps the purpose-trained KNN
classifiers (Phases 1–3) as the sole source of truth for scores, and uses the LLM for what it's
actually good at: turning structured numbers into calibrated, plain-language prose.

**Flow** (`ai-observation-service.ts`, `ClaudeObservationService`): 4 independent "section" calls
run in parallel:

1. **Cytology (vision)** — the *one* exception to "never re-derives from raw images": Claude
   Vision directly compares the probe's images against **admin-defined cytomorphology reference
   ("etalon") parameters** — a name, an optional free-text description (extra criteria/
   characteristics beyond the name, sent to Claude alongside the image as context), plus one
   example image each — managed on the admin-only **Cytomorphology parameters** tab
   (`cytomorphology-service.ts`; `GET/POST/DELETE /v1/cytomorphology-params`, `GET
   .../:id/image`). Every probe image from the same verification
   gate (`gate.targets`) is sent alongside every defined etalon, each labeled by name/id/
   magnification; the model returns, per probe image, an estimated percentage of cells/structures
   matching each etalon parameter (e.g. "200x image: oval=80%, rounded=20%") plus a short overall
   summary — a JSON-schema-constrained structured output (`CytologyOutputSchema`,
   `CytologyObservation`). Etalon images are **grayscaled at ingestion** (`grayscaleImages`, the
   same middleware every other image route uses — see upload.ts) so an etalon matches what the
   probe images actually look like when compared. If no parameters are defined yet, or the probe
   has no images, the section returns `{ available: false }` without calling the API — same
   fallback convention as the other sections.
2. **Nuclear/CNAV** — live electro-active nuclei % (mean across the probe's analyzed pairs) and the
   biological-age estimate it implies.
3. **pH** — the patient's saliva pH, read from `questionnaire.single.salivaPh` (a plain numeric
   questionnaire item — see `Q_NUMBER_ITEMS` in `questionnaire.constants.ts` — not a bespoke field).
4. **Questionnaire** — the structured questionnaire (sex, age, reported areas/severity, habits).

A 5th **synthesis** call reads whichever of the 4 sections succeeded (cytology's per-image findings
are flattened to text first) and returns `{ summary, caveat }`; a section with no input (or a
failed LLM call) is marked unavailable and simply excluded from the synthesis input — one failed
section never fails the whole request. The nuclear computation itself is shared with
`report/generate` via two helpers (`checkReportGate`, `computeDiagnosisAndNuclear` in `app.ts`) so
the two routes can never silently diverge on what "the probe's numbers" means; cytology no longer
reads `computeDiagnosisAndNuclear`'s disease-score output — that concern (condition fit) is
distinct from cytomorphology (cell/structure appearance) and is still shown in the classic
`report/generate` report separately.

**Cytomorphology parameter storage** (`cytomorphology-service.ts`, mirrors the physiology config's
file-backed pattern plus the chat-attachment image-storage pattern): metadata in
`data/cytomorphology-params/params.jsonl` (id, name, description, ext, createdAt), image bytes at
`data/cytomorphology-params/<id>.<ext>`. Admin-only end to end (like Physiology) — never exposed to
non-admin users. No hard cap on how many parameters can be defined, but each one adds an image to
every future cytology vision call — more parameters/probe images means more tokens and latency.

**Hard invariant — `AlbumTest.notes` is never sent to Claude.** The same "never read by any model
path" rule that applies to the specialist notes for the local classifiers (§4A) applies here too;
`ObservationQuestionnaire` deliberately excludes it.

**Endpoint:** `POST /v1/album/:testId/ai-analyze` (**admin-only** — `adminOnly` middleware, no
credit charge). Same verification gate as `/diagnose` and `/report/generate` (409 `not_verified` /
`no_model` / `no_images`) — unverified images give meaningless scores regardless of which route
computes them. 503 `service_unavailable` if `ANTHROPIC_API_KEY` isn't configured (the server boots
fine without one; `/v1/health` exposes `aiObservationsAvailable`). The result is saved on
`AlbumTest.aiObservations` — a probe-level field, **not** nested under `report` — so it survives
independently of whether/when a report exists or gets regenerated. The frontend results modal
(reusing `AiObservationsComponent`) and the report PDF both read it from there; `report-pdf.ts`
takes it as a separate parameter since it's no longer part of `ProbeReport`.

> When this opens to non-admins, add a credit charge the same way `/report/generate` does
> (`OBSERVATIONS_COST` was removed when the action became admin-only — reintroduce it then).

**Models:** `ANTHROPIC_AGENT_MODEL` (the 4 section calls) and `ANTHROPIC_SYNTHESIS_MODEL` (the
synthesis call), both defaulting to `claude-opus-4-8`. An operator may point `ANTHROPIC_AGENT_MODEL`
at a cheaper model as an explicit cost/quality tradeoff — this is never changed automatically.

**§0 still applies.** Every agent's system prompt forbids diagnostic language and requires a
hedged, plain-language style; the synthesis call's `caveat` field is shown alongside the narrative
in the UI/PDF, and the feature never claims a diagnosis.

## 5. The GPU / Windows decision (important)

**Finding:** `@tensorflow/tfjs-node-gpu` (CUDA acceleration) is **Linux-only**. It will not natively use the RTX 4060 on Windows 11.

Worse: on this machine (Windows 11, Node v24), `@tensorflow/tfjs-node@4.22.0` has **no published prebuilt binary**, so `npm install` falls back to compiling from source — which needs Python + Visual Studio C++ build tools (not installed). So even CPU-mode `tfjs-node` is not viable here without a heavy toolchain install.

Options evaluated:

| Option | Runs on this PC? | GPU? | Trains? | Cost |
|--------|------------------|------|---------|------|
| **Pure-JS `@tensorflow/tfjs` (+ `sharp` decode)** ← chosen | **Yes — no native build** | No (CPU/WASM) | Yes | Zero compiler/toolchain. Slower than native, fine for a prototype. |
| `tfjs-node` (CPU) | No (needs build tools / missing prebuilt) | No | Yes | Multi-GB VS Build Tools + Python install. |
| WSL2 + `tfjs-node-gpu` | Via Linux subsystem | Yes | Yes | Documented driver/CUDA friction; extra moving parts. |
| **ONNX Runtime + DirectML** (frozen backbone) ← adopted for features (§5a) | **Yes** | **Yes (DX12)** | Backbone frozen; KNN "training" stays in JS | Great Windows GPU inference; `onnxruntime-node` ships a working DML EP here. |

**Decision:** Build on **pure-JS `@tensorflow/tfjs`** with **`sharp`** for image decode/resize. It installs with zero native compilation on any Node version, keeps the stack pure-TypeScript, and transfer learning keeps the compute light enough that CPU/WASM is acceptable. Revisit GPU only if throughput demands it:
- **Speed bump, same machine:** add `@tensorflow/tfjs-backend-wasm` (still no native build).
- **Path A (full TF GPU):** move the server into WSL2 and switch to `tfjs-node-gpu`.
- **Path B (inference speed):** run a stronger backbone through ONNX Runtime + DirectML.

This avoids blocking the build on a C++ toolchain or GPU driver setup.

### 5a. Pluggable backbone — ONNX Runtime + DirectML (ConvNeXt V2)

The embedder is a single seam (`Embedder` in ml-core), so the feature backbone is swappable without touching the
KNN store, save/load, provenance, or the fast-cache. To capture finer cell detail than MobileNet, **Path B is now
validated and implemented** (though not yet the live default):

- **`OnnxConvNextEmbedder`** (ml-core) runs **ConvNeXt V2-Tiny** via **`onnxruntime-node`**. Spike on this box
  confirmed the stock package exposes a working **DirectML** execution provider on the RTX 4060 (CUDA EP is *not*
  bundled and isn't needed): ConvNeXt V2-Tiny ONNX runs at **~10 ms/image on GPU** (~30 ms CPU) vs. minutes of
  tfjs CPU. It reuses the grayscale seam (`decodeForModel`), then **ImageNet-normalizes to NCHW float32** (ConvNeXt
  expects this, unlike MobileNet's `[-1,1]`), runs the ORT session on `['dml','cpu']`, and uses the model's
  **1000-d ImageNet `logits` as the KNN embedding** (no Python needed). A richer penultimate pooled feature would
  need a one-time offline `timm`/Optimum export — a later upgrade.
- **Model file:** `Xenova/convnextv2-tiny-1k-224` ONNX (~110 MB), gitignored at `packages/server/models/`,
  fetched with `npm run fetch-model`; path via `CONVNEXT_ONNX_PATH`.
- **Status: LIVE default** (`EMBEDDER=convnext`; `EMBEDDER=mobilenet` falls back to the tfjs MobileNet path).
  The server builds the embedder from config and injects it into `BioCellMlService`. Switching backbones requires a
  **wipe + re-teach** — the embeddings aren't comparable, so the model cache (1024-d MobileNet vectors) and
  provenance must be cleared; the ConvNeXt model is then taught from scratch.
- **Caveat unchanged (§7):** a *frozen* classification backbone embeds whole-image texture/shape; it doesn't
  localize/count nuclei. ConvNeXt improves separability of subtle morphology but isn't segmentation — true
  per-nucleus detail would need fine-tuning or a dedicated model later.

**Startup model cache (fast restarts).** Because embedding is CPU-bound, rebuilding every model from
`provenance.jsonl` on each start grew to **minutes** as the example set grew. So each trained KNN model is also
saved to its `model/*.json` file after every teach, and `init` **loads that file when it's at least as new as the
provenance log** (mtime check) — restarts then take seconds. Provenance stays the durable source of truth: if a
model file is missing or older than the provenance (e.g. taught on another machine, or the cache was deleted),
`init` re-embeds from provenance once and re-saves the cache. The first start after this change still does one full
rebuild to populate the cache.

## 6. Exposing to the web (later phase — design now)

Do **not** port-forward the raw server. Plan:

- **Tunnel:** Cloudflare Tunnel (free, gives HTTPS + a stable hostname) or `ngrok`.
- **Auth:** API key (header) at minimum before any public exposure.
- **Limits:** request rate limiting + max upload size (see CLAUDE.md §upload).
- **Validation:** strict image MIME + content sniffing on every upload.
- **Availability caveat:** the PC must be on/awake to serve. If 24/7 is needed later, the same `ml-core` can move to a cloud GPU host.

## 7. Honest accuracy caveat

Transfer learning works well for visually distinct classes (cell shape, density, stain color). For *subtle* biomedical distinctions it will hit a ceiling and need more/cleaner data and possibly a stronger model. **Not for clinical diagnosis** without formal validation/approval. This is a research/prototyping tool.

## 8. Build order

1. ✅ Architecture doc (this) + guardrails (`CLAUDE.md`).
2. ✅ `ml-core`: load MobileNet, embed an image, KNN add/predict, save/load. Unit-tested + integration smoke verified.
3. ✅ `server`: wrap ml-core in the API; 10 API tests pass; full teach→predict→save verified over HTTP from localhost.
4. ✅ `frontend`: Angular (v22, zoneless) teach/test UI. Builds, 3 unit tests pass, verified live in-browser against the API (health/teach/predict, CORS working).
5. ⬜ Hardening + tunnel + auth for web exposure (complete the §5 gate in CLAUDE.md).
6. ⬜ (Optional) GPU path A or B if needed.

## 9. Decisions (resolved 2026-06-17)

- **Image type:** Brightfield microscopy. Good MobileNet fit; generic resize+normalize preprocessing is appropriate.
- **Web roles:** **Single user teaches; remote users only predict.** Simplifies security — `/teach` and `/train` are owner-only (auth), `/predict` is the public-facing route. No multi-user accounts/moderation needed.
- Class count / examples per class: TBD as real data arrives; design imposes no fixed limit.
