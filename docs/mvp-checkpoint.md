# MVP checkpoint: database and API contract

Feature scope is frozen at this checkpoint. The app uses SQLite (`node:sqlite`) with `DB_PATH` set to a persistent disk in production. No PostgreSQL migration is planned.

## New SQLite tables

Both tables are added with `CREATE TABLE IF NOT EXISTS`; migration leaves existing personal wishes private.

| Table | Columns | Keys and cleanup |
| --- | --- | --- |
| `group_wishlist_items` | `group_id TEXT NOT NULL`, `item_id TEXT NOT NULL`, `user_id TEXT NOT NULL` | Primary key `(group_id, item_id)`; `(group_id, user_id)` references `group_members` with `ON DELETE CASCADE`; `item_id` references `wishlist_items` with `ON DELETE CASCADE`; index on `user_id`. The same item can be linked to several groups. |
| `group_avoid_notes` | `group_id TEXT NOT NULL`, `user_id TEXT NOT NULL`, `avoid_note TEXT NOT NULL DEFAULT ''` | Primary key `(group_id, user_id)`; references `group_members(group_id, user_id)` with `ON DELETE CASCADE`. |

Existing `users.avoid_note` remains the personal preference. The assigned Santa receives the group preference from `group_avoid_notes` and only items linked through `group_wishlist_items` for that group. Removing a membership cascades both group records; deleting a personal item cascades its group links.

## API additions and changed responses

All routes below require a bearer token. IDs are strings. Error responses have `{ "error": string }`.

| Method and path | Request | Success response | Access |
| --- | --- | --- | --- |
| `GET /api/groups/:id/my-wishlist` | None | `{ "items": [{ "id": string, "title": string, "comment": string, "link": string, "sizeNote": string, "shared": 0 \| 1 }], "avoidNote": string }` | Group member; only their own personal items. |
| `PUT /api/groups/:id/my-wishlist/:itemId` | No body | `{ "ok": true }` | Member and owner of item; idempotent share. |
| `DELETE /api/groups/:id/my-wishlist/:itemId` | No body | `{ "ok": true }` | Owner of linked item; keeps personal item. |
| `PUT /api/groups/:id/my-avoid` | `{ "avoidNote": string }`, max 1000 characters | `{ "avoidNote": string }` | Group member. |
| `DELETE /api/groups/:id/members/:userId` | No body | `{ "ok": true }` | Organizer, before draw, for another member only. |

`GET /api/wishlist` now returns each own `WishlistItem` with `groups: [{ id, name }]`; it remains private to the authenticated user. `GET /api/groups/:id/my-assignment` returns `assignment.recipient.wishlist` with only that group's shared items and `assignment.recipient.avoidNote` with that group's note. `POST /api/groups/:id/reveal` requires the organizer, a completed draw, and the gift exchange date to have arrived. `GET /api/groups/:id/reveal` requires membership and `status = 'revealed'`.

Frontend [types.ts](../frontend/src/types.ts) adds optional `WishlistItem.groups?: Array<{ id: string; name: string }>`. The group wishlist screen uses `WishlistItem & { shared: number }` for `GET /my-wishlist`. Existing `GroupSummary.status` remains `'open' | 'drawn' | 'revealed'`.

## Render cutover and backup

The Blueprint sets `plan: starter`, disk name `secret-santa-data`, mount path `/var/data`, size 1 GB, `DB_PATH=/var/data/secret-santa.db`, `NODE_ENV=production`, and `ALLOW_DEV_AUTH=false`. Production code also forces development auth off. Keep `JWT_SECRET` and `BOT_TOKEN` in Render environment settings; do not put their values in Git.

1. **Before changing the service**, determine whether the current database still exists and obtain a consistent copy. Its old path is `/opt/render/project/src/backend/data/secret-santa.db`. A free Render web service has neither Dashboard Shell nor SSH. Upgrading or attaching a disk starts a new deployment, which can discard that old ephemeral file. If the service is still free and there is no earlier backup, stop here and arrange a recovery path before changing the plan. Do not assume the old file will appear on the new disk.
2. If Shell/SSH is already available on the running service, open **Render Dashboard → service → Shell**, or use the SSH command shown under **Connect → SSH**. Make a consistent backup with `VACUUM INTO`, for example:

   ```sh
   node -e 'const {DatabaseSync}=require("node:sqlite"); const db=new DatabaseSync(process.argv[1]); db.prepare("VACUUM INTO ?").run(process.argv[2]); db.close()' /opt/render/project/src/backend/data/secret-santa.db /tmp/secret-santa-backup.db
   ```

   Copy `/tmp/secret-santa-backup.db` off the service using `scp -s` and the service's SSH address. Confirm the copy with SQLite `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and row counts for `users`, `groups`, `group_members`, `wishlist_items`, `assignments`, `anonymous_messages`, plus `assignments.bought_at` and `received_at`. Keep the backup outside the repository.
3. In **Render Dashboard → service → Settings**, select a paid Starter compute plan. In **service → Disk**, choose **Add disk** and enter name `secret-santa-data`, mount path `/var/data`, size `1 GB`. In **service → Environment**, set `DB_PATH=/var/data/secret-santa.db`, `NODE_ENV=production`, `ALLOW_DEV_AUTH=false`, and the required secrets. These values must match `render.yaml`; avoid a Blueprint sync until the backup is secured.
4. During a write-free cutover, copy the verified backup to `/var/data/secret-santa.db` on the disk-backed instance, then restart it. Check the same counts and status timestamps. Only resume traffic after verification. Render disks are mounted at runtime, so build and pre-deploy commands cannot restore the database.
5. Create a test group, wish, draw, message, and gift status. Restart or redeploy and verify the same records again. This live verification has not yet been performed.

Render documents [disk setup and limitations](https://render.com/docs/disks), [Shell/SSH availability](https://render.com/docs/ssh), and [Blueprint disk fields](https://render.com/docs/blueprint-spec).
