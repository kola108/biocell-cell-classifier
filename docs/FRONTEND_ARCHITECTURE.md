# Frontend Architecture — BioCell Analyzer (Angular)

Rules for the Angular app. Read with [CLAUDE.md](../CLAUDE.md) and [ARCHITECTURE.md](ARCHITECTURE.md).
Goal: a **scalable, testable** app where UI and business logic are strictly separated, so new
entities/features can be added by repeating one well-defined pattern.

Status: active · Angular v22 (standalone, **zoneless**, signals) · Vitest · ESLint flat config.

---

## 1. Folder layout

```
src/app/
├─ core/                      # app-wide, non-feature singletons & helpers
│  ├─ http/                   # ApiClient (only place that talks HTTP) + DTO types + authInterceptor
│  ├─ auth/                   # route guards (authGuard, guestGuard)
│  ├─ theme/                  # ThemeService (light/dark, signal + data-theme on <html>)
│  ├─ utils/                  # pure helpers (no Angular deps where possible)
│  └─ data-access/            # state, one folder PER ENTITY
│     └─ {entity}/
│        ├─ {entity}.store.ts        # the ONE signal store service for the entity
│        └─ {entity}.store.spec.ts
├─ features/                  # smart/container components, one folder per feature
│  └─ {feature}/{feature}.container.ts
├─ shared/                    # reusable dumb components, directives, pipes
│  ├─ ui/{name}/{name}.component.ts
│  └─ constants/app.constants.ts   # app-wide constants + shared union types
└─ app.ts                     # shell: header + <router-outlet>
```

## 2. State management (one signal store per entity)

Each entity is a single `@Injectable({ providedIn: 'root' })` service that holds its own state in
signals. No Redux layering (no actions/reducers/selectors), no separate facade — the store **is**
the public API that components inject.

Shape of every store:

```ts
@Injectable({ providedIn: 'root' })
export class ExampleStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);

  // 1. PRIVATE writable state
  private readonly _items = signal<Item[]>([]);
  private readonly _status = signal<'idle' | 'loading' | 'error'>('idle');

  // 2. PUBLIC read-only state (components read these)
  readonly items = this._items.asReadonly();

  // 3. PUBLIC derived state (computed)
  readonly isLoading = computed(() => this._status() === 'loading');

  // 4. ACTION methods (async/await — NO RxJS; mutate private signals; call the API)
  async load(): Promise<void> {
    this._status.set('loading');
    try {
      this._items.set(await this.api.listItems(this.config.apiBaseUrl()));
      this._status.set('idle');
    } catch (err) {
      this._status.set('error');
    }
  }
}
```

Hard rules:
- **Only the store mutates its state**, and only via its private signals' `.set()/.update()`.
- **Expose state read-only** — `asReadonly()` for raw signals, `computed()` for derived values. Never expose a writable signal.
- **Action methods are the public write API.** They use plain `async/await` (the API client returns Promises). On error, set an error signal — don't throw to components.
- **No RxJS in stores or components.** `HttpClient`'s Observables are converted to Promises inside `ApiClient` (`firstValueFrom`); nothing else touches RxJS.
- The store reads the API base URL from `ConfigStore`; it never injects `HttpClient`.

## 3. Components: smart (container) vs dumb (presentational)

- **Containers** (`features/**`): inject **stores** (the entity services), read their signals, call their methods, pass data down. No `HttpClient`, no business logic.
- **Presentational** (`shared/ui/**`): **no injected services**. Receive data via `input()`, emit events via `output()`. Pure, reusable, trivially testable.
- All components are **standalone**, `ChangeDetectionStrategy.OnPush`, and use `input()`/`output()`/signals (not decorators).
- **Markup lives in external files.** Every component uses `templateUrl: './x.component.html'` (sibling `.html`) — never an inline `template` string; same for `styleUrl`/`.scss`. The `.ts` is logic-only, and angular-eslint lints the `.html` (its `**/*.html` rules apply to external templates).
- **DI via `inject()`, init via `ngOnInit`.** Dependencies are injected through field initializers (`private readonly x = inject(X)`), not constructor parameters. The constructor isn't used for initialization — data loading / setup goes in `ngOnInit`, and `effect()`s are created as field initializers (which run in an injection context). Components/stores generally have no constructor at all.
- **Shared constants live in `shared/constants/`.** Module-level constants and standalone union types are not declared inside component `.ts` files — they go in `shared/constants/app.constants.ts` (e.g. `Tab`, `Verdict`, `MAGNIFICATION_GROUPS`, `DIAGNOSE_COST`, `COMMUNICATION_POLL_MS`) and are imported. Domain DTOs/enums still live in `core/http/api.types.ts`; i18n keys in `core/i18n`.
- Data flows **down via inputs**, events flow **up via outputs**.

## 4. core/http

- One `ApiClient` service wraps `HttpClient`. It is **stateless** (base URL passed by the caller) and its methods return **Promises** (`firstValueFrom`), so stores use `async/await`.
- Every new endpoint is a new **typed method** on `ApiClient` (owns the `/v1/...` path + request/response types). Stores call that method — they never build URLs or touch `HttpClient`.
- **`authInterceptor`** (registered in `app.config.ts` via `withInterceptors`) attaches `Authorization: Bearer <token>`, reading the token from `AuthStore`. So `ApiClient` methods never deal with auth headers.
- DTO interfaces live in `core/http/api.types.ts`.

## 5. Routing & auth

- Routes in `app.routes.ts` use lazy `loadComponent`. Guards in `core/auth/`: `authGuard` (redirect to `/login?returnUrl=…` when signed out), `guestGuard` (keep signed-in users off `/login`).
- The `AuthStore` owns login state (token + user + role), persists to `localStorage`, and restores on construction. The shell gates views on `isAuthenticated`/`isAdmin`; the backend independently enforces roles.

## 5a. Internationalization (i18n)

Runtime, signal-based — no `@angular/localize`, no per-locale builds. Switching language is **live** (no reload).

- **`core/i18n/translations.ts`** — flat `{ key → string }` dictionaries for each locale (`en`, `ru`, `uk`, `pl`), plus the `LANGS`/`Lang` types and the `LANGUAGES` list (code + native label). English is the fallback; a missing key returns the key itself. Placeholders are `{name}`.
- **`I18nStore`** (`core/i18n/i18n.store.ts`, `providedIn: 'root'`) — holds the current `lang` **signal** (seeded from `localStorage` → browser language → `en`), `setLang()` (persists + sets `<html lang>`), and `translate(key, params?)`. Reading `lang()` (directly or through `translate`) inside a template makes that view re-render on change.
- **`TranslatePipe`** (`| t`) — the way components display text: `{{ 'action.save' | t }}`, `{{ 'cost' | t: { n: 100 } }}`. It's **impure** and runs an `effect` on `lang()` that calls `markForCheck()`, so even OnPush / presentational components update live (they use the pipe rather than injecting the store, preserving the dumb-component rule). Smart components may also call `I18nStore.translate()` for strings built in TypeScript.
- **Language switcher** — dumb `LanguageSwitcherComponent` (`languages`/`current` inputs, `selected` output) lives in the app-shell settings menu, wired to `I18nStore`. Visible to every signed-in user.
- **Rule:** never hardcode user-facing text; add each key to **all four** locales in the same change (see CLAUDE.md §7a). Scope so far: shell, navigation, login, account, and the high-traffic album/probe-editor actions; remaining screens are translated incrementally.

## 6. Naming & conventions

- Files: kebab-case. Classes: `PascalCase`. Component selectors: `app-*` (kebab); directives: `app*` (camel) — enforced by ESLint.
- One public class per file. Use `inject()` over constructor injection.
- Explicit return types on methods; `import type { … }` for type-only imports; no `any` outside specs.

## 7. Testing (target > 90% coverage, enforced)

Coverage gate is in `angular.json` (`coverageThresholds` 90 for statements/branches/functions/lines). What to test:
- **Stores**: provide a fake `ApiClient` (`{ provide: ApiClient, useValue: { method: () => Promise.resolve(...) } }`); `await` each action and assert the public signals on success **and** error paths. `ConfigStore` is real (`providedIn: 'root'`).
- **Presentational components**: render with inputs; assert DOM and that outputs emit. Drive real DOM events (`change`/`input`/`click`) — not just direct method calls — so template listener closures are covered.
- **Containers**: provide fake stores (`{ provide: XStore, useValue: { …signals + vi.fn() methods } }`); assert wiring.
- Run: `npm test` · `npm run lint` · `ng test --watch=false --coverage` (enforces the gate).

## 8. Adding a new entity (the repeatable recipe)

1. `core/data-access/{entity}/{entity}.store.ts`: one `@Injectable({ providedIn: 'root' })` service — private `signal`s, public `asReadonly()`/`computed()`, async action methods calling `ApiClient` (base URL from `ConfigStore`).
2. Add any endpoint as a typed Promise method on `ApiClient` + its DTOs in `api.types.ts`.
3. Add presentational component(s) in `shared/ui/**` and a container in `features/**` that injects the store.
4. Write `{entity}.store.spec.ts` (success + error) and component/container specs. Keep coverage ≥ 90%.

> History: this used to be a Redux-style layout (state/actions/reducer/selectors/store + facade,
> RxJS). It was simplified to a single signal store per entity for less boilerplate. The store is
> still the only injection point, so swapping internals later won't touch components.
