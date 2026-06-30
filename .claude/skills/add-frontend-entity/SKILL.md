---
name: add-frontend-entity
description: Scaffold a new state-management entity in the Angular frontend (frontend/) following the project's single signal-store architecture. Use when adding a new domain entity or feature to the BioCell Analyzer frontend — e.g. "add a <name> entity", "add state for <X>", "create a new feature for <Y>".
---

# Add a frontend entity

Create a new entity that obeys the architecture in `docs/FRONTEND_ARCHITECTURE.md`
and `CLAUDE.md` §7a. Mirror the existing **prediction** store exactly
(`frontend/src/app/core/data-access/prediction/prediction.store.ts`) — it is the
canonical reference. State lives in **one signal store service per entity**
(no actions/reducers/selectors, no facade, no RxJS).

## Before you start
1. Read the reference: `frontend/src/app/core/data-access/prediction/prediction.store.ts` (+ its spec) and `core/http/api-client.service.ts`.
2. Confirm the entity name (kebab-case, singular, e.g. `sample`), its state shape, and which API calls it makes.

## Files to create (replace `{entity}` / `{Entity}`)

`frontend/src/app/core/data-access/{entity}/{entity}.store.ts`:
- `@Injectable({ providedIn: 'root' }) class {Entity}Store`.
- `inject(ApiClient)` and `inject(ConfigStore)` (for the base URL). Never inject `HttpClient`.
- **Private writable signals** for raw state (`private readonly _x = signal(...)`).
- **Public read-only state**: `readonly x = this._x.asReadonly()` and `readonly y = computed(() => …)` for derived values. Never expose a writable signal.
- **Action methods**: plain `async`/`await` (ApiClient returns Promises). Set a loading/status signal, `try { … } catch (err) { this._error.set(toErrorMessage(err)); }`. Don't throw to components.

If the endpoint is new:
- Add a typed Promise method to `ApiClient` (`core/http/api-client.service.ts`) that owns the `/v1/...` path, wrapping the `HttpClient` call in `firstValueFrom`.
- Add request/response DTOs to `core/http/api.types.ts`.

If it needs UI:
- `frontend/src/app/shared/ui/{name}/{name}.component.ts` — presentational, `OnPush`, `input()`/`output()` only, NO injected services.
- `frontend/src/app/features/{feature}/{feature}.container.ts` — smart, `OnPush`, injects the store(s), passes signals down / handles child outputs. Wire it into a route (`app.routes.ts`) or the shell (`app.ts`/`app.html`) as needed.
- **Always use an external template: `templateUrl: './{name}.component.html'`** with the markup in a sibling `.html` file — never an inline `template: \`…\`` string. (Same for any styles: `styleUrl` + `.scss`, never inline `styles`.) Keeps `.ts` files logic-only and lets angular-eslint lint the template.

## Tests (required — coverage gate is 90%, enforced)
- `{entity}.store.spec.ts` — `TestBed` with `{ provide: ApiClient, useValue: { method: () => Promise.resolve(...) } }` (ConfigStore is real). `await` each action and assert the public signals on **success and error** paths; also the empty-input/no-op guards.
- New components get a render + I/O spec; drive **real DOM events** (`change`/`input`/`click`), not just direct method calls, so template listeners are covered.
- New guards: test allow + redirect with `TestBed.runInInjectionContext`.

## Rules to obey (ESLint will fail otherwise)
- Explicit return type on every method; `import type { … }` for type-only imports; no `any` outside spec files; single quotes.
- No RxJS in stores/components. No `HttpClient` outside `core/http`. Components inject stores (never build URLs or call the API directly).
- Standalone + `OnPush` + signals everywhere.
- **External `templateUrl` (`.html`) — no inline `template` strings.** Likewise `styleUrl`, not inline `styles`.
- **`inject()` for DI (field initializers), never constructor params.** No constructor for initialization — load data / set up in `ngOnInit`; create `effect()`s as field initializers. Avoid constructors entirely where possible.
- **No inline constants/standalone union types in a component `.ts`.** Put module-level constants and shared unions (`type Tab`, `type Verdict`, group lists, costs, intervals) in `shared/constants/` (e.g. `app.constants.ts`) and import them. Domain DTOs/enums go in `core/http/api.types.ts`.

## Verify before finishing
Run from `frontend/`:
```
npm run lint
ng test --watch=false --coverage   # enforces the 90% gate
npm run build
```
All three must pass. If coverage dips below 90%, add focused specs for the new store/component.
