# Final sprint integration contract

Baseline: `dd78fc4d90b0fc088dff4c26fb881dae00fbe66f`. SQLite remains the production database. Feature branches are `sprint/experience`, `sprint/ai`, `sprint/memories`, and `sprint/business`. The integration lead owns central registration and deployment files.

## Ownership

| Agent | New SQLite table/index prefix | API namespace | Feature module |
| --- | --- | --- | --- |
| Experience | `experience_` | `/api/groups/:id/experience/*` | `backend/src/features/experience.ts` |
| AI | `ai_` | `/api/ai/*` | `backend/src/features/ai.ts` |
| Memories | `memories_` | `/api/groups/:id/memories/*` | `backend/src/features/memories.ts` |
| Business | `business_` | `/api/groups/:id/business/*` | `backend/src/features/business.ts` |

Each agent puts schema changes in `backend/src/migrations/<feature>.ts` and exports `migrate(db: DatabaseSync): void`. Migrations run from `createDatabase()` after the MVP schema. Create new tables and indexes with `IF NOT EXISTS`; use foreign keys and explicit cascade behavior. Do not rewrite or drop existing tables, backfill private data into public tables, or change existing assignment and wishlist queries without coordination.

Each feature module exports `registerRoutes(app: Express, db: DatabaseSync, requireAuth: ReturnType<typeof createAuthMiddleware>, notifier: NotificationService): void`. The integration lead imports and registers the modules in `backend/src/app.ts`. New frontend screens and styles stay in feature owned files. The integration lead handles `frontend/src/App.tsx`, `frontend/src/screens/GroupDetailScreen.tsx`, `frontend/src/types.ts`, and `frontend/src/lib/i18n.tsx`. No feature agent edits `render.yaml` or shared package manifests. Report dependency requests with exact package/version and reason.

All new endpoints use bearer authentication, camelCase JSON, string IDs, ISO date strings, Zod request validation, and `{ "error": string }` for errors. Group endpoints verify membership on the server; organizer mutations verify `groups.organizer_id`. Keep responses scoped to the current group and caller. Never expose assignment pairs, Santa identity, private wishlist items, or guess correctness before authorized reveal. Frontend hiding is not an access control. The official reveal requires the gift date and the organizer action; new features must not create an earlier reveal path.

Suggested initial route allocation is below. Agents must submit the final method, path, request schema, response schema, access rule, and reveal timing in their handoff before integration.

| Feature | Allocated endpoints |
| --- | --- |
| Experience | `GET .../wrapped`, `GET/POST .../clues`, `POST .../guesses`, `GET/POST .../letters` |
| AI | `POST /api/ai/elf`, `POST /api/ai/marketplace-import` |
| Memories | `GET .../wrapped`, `GET/POST .../awards`, `GET/POST .../gratitude` |
| Business | `POST .../import`, `GET/POST .../contributions` |

The two Wrapped routes are distinct: `experience/wrapped` is personal; `memories/wrapped` is group content. Agents must avoid generic `/api/groups/:id/wrapped` routes.

## Baseline data and privacy contract

The existing tables are `users`, `groups`, `group_members`, `exclusions`, `wishlist_items`, `assignments`, `anonymous_messages`, `notifications`, `group_wishlist_items`, and `group_avoid_notes`. New tables must reference these by ID without mutating their semantics. `group_wishlist_items` is the only source of wishes visible to a Santa for that group. Personal `wishlist_items` remain private by default. Membership removal cascades group wishlist links and group avoid notes, while keeping the account and personal wishes.

Existing MVP routes are documented in [mvp-checkpoint.md](mvp-checkpoint.md). In particular, `GET /api/groups/:id/my-assignment` returns only the recipient's wishes shared with that group. `POST /api/groups/:id/reveal` is organizer only, after the gift date and draw. `GET /api/groups/:id/reveal` requires membership and `status = 'revealed'`. Do not add other endpoints that return the same hidden identities before these gates.

The frontend uses the interfaces in `frontend/src/types.ts` and `apiRequest<T>` from `frontend/src/lib/api.ts`. Agents submit proposed feature types and RU/KZ/EN translation keys; integration adds shared declarations and translations once routes are stable.

## Merge and release gates

Each agent sends commit SHA, changed files, schema and route contract, dependencies, tests, and known conflicts. Integration reviews and merges one branch at a time, then runs migration tests against an existing database, backend regression and authorization tests, frontend type checks, and a production build. No production deploy occurs until those pass and a recoverable database backup is confirmed. Render must use `DB_PATH=/var/data/secret-santa.db` on the persistent disk; production development auth remains disabled.
