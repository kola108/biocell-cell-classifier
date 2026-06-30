---
name: add-api-route
description: Add a new HTTP endpoint to the backend API (packages/server) following the project's auth + validation + error-handling + testing pattern. Use when adding a route/endpoint to the BioCell Analyzer server — e.g. "add a /v1/<x> endpoint", "expose <operation> over the API", "add a route to delete a class".
---

# Add an API route

Add an endpoint to `packages/server` that obeys `CLAUDE.md` §3/§3a/§4/§5 and the
existing routes in `src/app.ts`. Keep transport thin: routes validate + delegate;
all ML/business logic lives in the `MlService` (and `ml-core`), never in the route.

## Before you start
- Decide: method + path (versioned under `/v1`), auth level, request shape, response shape.
- Read `src/app.ts` (route patterns), `src/ml.ts` (the `MlService` interface), `src/auth.ts`, `src/upload.ts`.

## Steps

1. **Business logic in the service, not the route.** If the route needs new behaviour, add a method to the `MlService` interface (`src/ml.ts`) and implement it in `src/ml-service.ts` (`BioCellMlService`). The route only validates input and calls the service.

2. **Auth.** Choose middleware (JWT-based, see `auth.ts`):
   - admin-only (teach/model/destructive): `authed, adminOnly` (i.e. `requireAuth(auth)` then `requireRole('admin')`).
   - any authenticated user (read/predict): `authed`.
   - genuinely public: only `/v1/health` and `/v1/auth/login`.
   All other routes MUST require a valid token (CLAUDE.md §5). The user is on `res.locals.user`.

3. **Validation at the boundary** (CLAUDE.md §3):
   - JSON/text fields: validate with a `zod` schema; on failure return `400 { error: 'bad_request', message }`.
   - File uploads: reuse `upload` (multer, size-limited) + `wrap(validateImageContent)` (MIME allowlist + magic-byte sniffing). Use the server-generated extension from `res.locals.imageExt`; never trust client filenames.

4. **Async handlers** must be wrapped in `wrap(...)` so rejections reach the central error handler. Return the predictable JSON shape; let the error handler produce `500`. Never leak stack traces.

5. **Rate limiting** — add the shared `limiter` to any route that does real work (anything accepting uploads or doing inference/training).

6. **Logging** — use `logger` (never `console.*`). Don't log secrets or full bodies.

7. **Tests** (`test/api.test.ts`, node:test + supertest with the `FakeMl` service):
   - happy path (200 + body), missing/invalid auth (401), invalid input (400), and any domain error (e.g. 409). For uploads, also the magic-byte rejection (415) and oversize (413) paths.
   - If you added an `MlService` method, extend `FakeMl` to implement it.

## Verify before finishing (from `packages/server`)
```
npm run lint     # ESLint flat config — must pass
npm run build    # strict tsc
npm test         # node:test + supertest
```

## Don'ts
- No business logic, file I/O, or tfjs calls inside a route handler — delegate to the service.
- No `any`, no `console.*`, no unvalidated input, no client-supplied filenames on disk.
- Don't break the response contract: always `{ error, message }` + correct HTTP status on failure.
