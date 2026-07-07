---
name: route
description: Locate where a feature/topic lives in the BioCell codebase before reading or editing — consult the context router (docs/CONTEXT_ROUTER.md) to jump straight to the owning files + architecture section instead of scanning the whole repo. Use at the START of any coding task, and whenever asked "where is X", "which file handles Y", "add/change Z", or to find the code for a feature.
---

# Route a request to the right code

Purpose: **avoid reading the whole codebase**. The repo has a map — use it to open only the files that own the task.

## Steps
1. **Read `docs/CONTEXT_ROUTER.md`.** It lists every feature **Area** → its files (FE/BE/ML), routes, and the
   `docs/ARCHITECTURE.md` section.
2. **Match the request** to one or more Areas (e.g. "PDF wrong" → *Report + PDF*; "add a disease condition" →
   *Diagnosis* + `classes.ts`/`api.types.ts`; "external link down" → *Serving/ops*; "translate X" → *i18n*).
3. **Open only** the listed files + the linked ARCHITECTURE §. Order: the store/service (logic) first, then the
   component/route/template. Prefer `Grep`/`Glob` for a specific symbol over reading whole files.
4. **Scaffolding shortcuts:** a brand-new HTTP endpoint → use the **add-api-route** skill; a brand-new
   frontend entity/store → **add-frontend-entity**.
5. If the request spans areas the router doesn't list (or the map is stale), do a minimal targeted search, then
   **update `docs/CONTEXT_ROUTER.md`** (and `ARCHITECTURE.md` if behavior changed) in the same change — the
   router must stay accurate so the next task is cheap.

## Don'ts
- Don't read `app.ts`, `translations.ts`, or `album.store.ts` end-to-end when you need one route/key/action —
  grep for the symbol the router points you to.
- Don't skip the router because a task "seems small"; the whole point is to not re-derive the map each time.

## Keep it current
When you add, move, or rename a feature, add/adjust its **Area** entry in `docs/CONTEXT_ROUTER.md`. Treat a
missing or wrong router entry as a bug in the same change.
