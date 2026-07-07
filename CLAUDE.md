# Project Guardrails — BioCell Analyzer

Rules for anyone (human or AI) writing code in this repo. Read `docs/ARCHITECTURE.md` first.
These exist to keep a teach-and-test image classifier that will eventually be exposed to the public web **safe, correct, and maintainable**.

> **ROUTE FIRST.** Before touching code for any task, consult **`docs/CONTEXT_ROUTER.md`** to locate the
> owning files + `ARCHITECTURE.md` section for the request, and open **only those** — do not scan or read the
> whole codebase. (Invoke the **route** skill, or read the router directly.) If the router is missing an area
> or is out of date, fix it in the same change.

---

## 0. Golden rules

1. **No clinical claims.** This is a research/prototyping tool. Never label output as diagnostic. Keep the §accuracy caveat visible in the UI.
2. **Foundation before features.** Don't add a feature until the architecture doc covers it. If a change contradicts the doc, update the doc in the same change.
3. **Pure TypeScript.** No Python in the runtime path. Backend = Node + TypeScript, frontend = Angular.
4. **`ml-core` stays transport-agnostic.** No Express/HTTP types inside `ml-core`. The server depends on ml-core, never the reverse.

## 1. Language & tooling

- **TypeScript strict mode on** (`"strict": true`, `noUncheckedIndexedAccess`, `noImplicitOverride`). No `any` unless justified with a comment.
- Node **v20+** (LTS). Pin the version in `.nvmrc` / `engines`.
- ESM modules (`"type": "module"`).
- Lint + format: ESLint + Prettier. CI must pass before merge.
- One package manager (npm). Commit the lockfile.

## 2. Machine learning rules

- **Transfer learning only** — the feature backbone is **frozen**; we only ever add examples to the KNN store, never train the backbone. The backbone is **pluggable** behind the `Embedder` seam and chosen by `EMBEDDER`: **`OnnxConvNextEmbedder` (ConvNeXt V2-Tiny via ONNX Runtime + DirectML/GPU) is the live default**; `MobileNetEmbedder` (pure-JS tfjs) is the fallback. See ARCHITECTURE.md §5a. Swapping backbones requires **re-teaching from scratch** (embeddings aren't comparable across backbones).
- Centralize **preprocessing** behind the embedder. Grayscale + resize live in `decodeForModel` (`ml-core`); each backbone then applies its own normalization/layout (MobileNet: `[-1,1]`, NHWC; ConvNeXt: ImageNet mean/std, NCHW). Teach and predict **must** go through the **same embedder instance** so preprocessing is identical — mismatch here is the #1 silent accuracy bug.
- **The model learns on grayscale, not colour.** `decodeForModel` converts every image to grayscale (kept 3-channel R=G=B) before embedding, so *all* paths — teach, predict, teach-from-test, replays of old data — see grey regardless of the stored bytes' colour. It is idempotent with the upload-boundary graying (§4). Changing this requires **re-teaching** any existing model.
- **Dispose tensors** (`tf.tidy` / `tensor.dispose()`). tfjs does not garbage-collect GPU/CPU tensors — leaks crash a long-running server.
- The model + its **class list** are one unit. Saving a model without its label mapping is a bug.
- Record **dataset provenance**: store each example image with its label and a timestamp so the training set is reproducible.
- Never claim a confidence number the model didn't produce. Return real scores; surface low-confidence predictions as "uncertain".
- Make runs **reproducible** where possible (fixed seeds for the trainable head in stage B).

## 3. API rules

- Validate every input at the boundary (a schema validator, e.g. `zod`). Reject early with clear errors.
- Predictable JSON error shape: `{ error: string, message: string }` + correct HTTP status. Never leak stack traces to clients.
- All ML calls are async and **must not block** the event loop on huge images — cap dimensions before inference.
- Version the API (`/v1/...`) so the contract can evolve.
- `/health` must report `modelLoaded` and known classes.

## 3a. Backend production practices

The server will be exposed to the web, so it must behave like a production service:

- **Structured logging** — use `src/logger.ts` (JSON to stdout/stderr), never `console.*` (enforced by ESLint `no-console`). Never log secrets, API keys, or full request bodies. Log errors server-side with stack; never leak stacks to clients.
- **Graceful shutdown** — handle `SIGTERM`/`SIGINT`: stop accepting connections (`server.close`), let in-flight requests drain, then exit; force-exit after a timeout. (See `server.ts`.)
- **Process safety** — handle `unhandledRejection` and `uncaughtException`: log, then shut down so a supervisor can restart cleanly (a crashed-but-restarted process beats a zombie in a bad state).
- **`trust proxy`** — set it (via `TRUST_PROXY`) whenever the server runs behind a tunnel/reverse proxy, so `req.ip` and rate limiting key on the real client, not the proxy.
- **Layering & DI** — keep transport (routes) → service (`MlService`) → data (`ml-core`) separated. `createApp(ml, opts)` takes injected dependencies so it's testable without MobileNet.
- **Runtime** — Active-LTS Node, `NODE_ENV=production`, behind a process supervisor (pm2/systemd) in production.
- **Lint** — ESLint flat config (`eslint.config.js`, typescript-eslint): `no-console`, `no-explicit-any`, `explicit-function-return-type`, `consistent-type-imports`. `npm run lint` must pass in every package.

## 4. File-upload security (applies the moment uploads exist)

These are hard requirements before any public exposure:

- **Size limit** enforced at middleware level (start ~5 MB/image; reject larger).
- **MIME + content validation** — check the declared type *and* sniff actual file bytes (magic numbers). Allow only `image/png`, `image/jpeg`, `image/webp`. Never trust the extension.
- **Safe filenames** — generate server-side names; never use the client-supplied filename on disk.
- **Store outside web root**, in `./data/` (gitignored). Never serve the raw upload directory.
- **Rate limiting** per IP/key on `/teach` and `/predict`.
- Strip/ignore EXIF that isn't needed.

## 5. Web exposure (gate before going public)

A checklist that MUST be green before the server is reachable from the internet
(all currently met for the Cloudflare quick-tunnel deployment):

- [x] Auth required on all routes except `/v1/health` and `/v1/auth/login`. Login issues a JWT (HS256, `JWT_SECRET`); `requireAuth` verifies the bearer token; `requireRole('admin')` gates teach/model routes.
- [x] **Hashed stored passwords** (bcrypt, cost 12) — `users.json` holds `$2a$…` hashes; verify still accepts legacy plaintext for transition only. Use `npm run hash-password` to add users. `users.json` is gitignored.
- [x] Strong, random `JWT_SECRET` (48 hex in `.env`, not the placeholder); rotate on suspected leak.
- [x] HTTPS only via Cloudflare Tunnel (`cloudflared`), **not** raw port-forwarding. Quick-tunnel URL is ephemeral; use a named tunnel for a stable host.
- [x] Rate limiting active (incl. `/v1/auth/login`); `TRUST_PROXY=1` (hop count, one cloudflared) so limits key on the real client behind the tunnel. **Not `true`** — a permissive trust-proxy lets clients spoof `X-Forwarded-For` to bypass limits and makes express-rate-limit throw (`ERR_ERL_PERMISSIVE_TRUST_PROXY` → 500s).
- [x] Upload validation (§4) active.
- [x] Security headers via helmet; CSP allows the served SPA (`script-src 'self' 'unsafe-inline'` for the inline theme-init; `inlineCritical` disabled in the prod build so no inline `onload` is needed; `img-src`/`media-src` allow `blob:` for client-side image thumbnails and CNAV video-frame extraction).
- [x] No secrets in code — `.env` (gitignored), `.env.example` provided.
- [x] CORS: the SPA is served same-origin (no cross-origin calls); `FRONTEND_ORIGINS` still locks any direct cross-origin API use.

Single-origin deployment: the API server serves the built Angular app via `STATIC_DIR` and falls back to `index.html` for client routes; one tunnel exposes UI + API.

## 6. Secrets, data & git

- `.gitignore` must include: `node_modules/`, `data/`, `.env`, model artifacts, any real cell images, and **`users.json`** (credentials live under `data/`). Commit `users.example.json` with placeholders.
- **Never commit** real biological images, user data, or credentials.
- `.env.example` documents required env vars with placeholder values.

## 7. Testing

- `ml-core` has unit tests: preprocessing is deterministic, save→load round-trips, predict returns a valid class from a known set.
- At least one end-to-end test: teach 2 classes from sample images → predict correctly on a held-out image.
- A change that touches preprocessing or save/load **requires** a test.

## 7a. Frontend (Angular) rules

Full detail in [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md). In short:

- **Separate UI from logic.** Business logic + state live in **one signal store service per entity**: `core/data-access/{entity}/{entity}.store.ts`. Components never hold business logic.
- **The store owns state via signals:** private writable `signal()`s, exposed as public `asReadonly()` + `computed()` derived signals; **action methods** (plain `async/await`) mutate the private signals and call the API. No actions/reducers/selectors files, no separate facade layer.
- **Components inject the entity store directly** — never `HttpClient`. All HTTP goes through `core/http` (`ApiClient`, which returns **Promises** — no RxJS in stores/components).
- **Smart vs dumb:** containers (`features/**`) inject stores and orchestrate; presentational components (`shared/ui/**`) take `input()`/`output()` only, no injected services.
- Standalone + `OnPush` + signals everywhere. ESLint (flat config, angular-eslint) + Prettier must pass.
- **External templates only.** Every component uses `templateUrl: './x.component.html'` with markup in a sibling `.html` file — **never** an inline `template: \`…\``. Same for styles (`styleUrl` + `.scss`, never inline `styles`). Keeps `.ts` files logic-only and lets angular-eslint's template rules lint the markup.
- **`inject()`, not constructors.** Inject every dependency via a field initializer (`private readonly x = inject(X)`), never constructor parameters. Don't put initialization/side-effects in the constructor — do data loading and setup in `ngOnInit`, and create `effect()`s as field initializers (they run in an injection context). Avoid writing a constructor at all where possible.
- **No inline constants/standalone types in components.** Module-level constants (`DIAGNOSE_COST`, poll intervals, group lists, …) and shared union types (`type Tab = …`, `type Verdict = …`) live in **`shared/constants/`** (e.g. `app.constants.ts`), not inside a component `.ts`. Components import them. (Domain DTOs/enums stay in `core/http/api.types.ts`; i18n keys in `core/i18n`.)
- **Coverage ≥ 90%** (enforced via `angular.json` thresholds). New entity ⇒ a `{entity}.store.spec.ts` covering success + error paths.
- **i18n — no hardcoded user-facing text.** All display strings go through the `| t` pipe (templates) or `I18nStore.translate()` (TypeScript), using a key defined in **every** locale in `core/i18n/translations.ts` (en/ru/uk/pl; English is the fallback). Add the key to all four locales in the same change. Use `{name}` placeholders for interpolation — never build sentences by string concatenation. Presentational components use the `| t` pipe (they still inject no services). Switching language is **live** (a signal); the impure pipe + `markForCheck` re-render OnPush views. `aria-label`/`title` attributes should be translated too where they convey meaning.

## 8. Definition of done (per change)

- Builds with strict TS, lint + format clean.
- Tests pass; new logic has tests.
- Architecture doc updated if behavior/contract changed.
- No tensor leaks introduced (wrap in `tf.tidy` where applicable).
- If it touches uploads or routes, §4/§5 still hold.
