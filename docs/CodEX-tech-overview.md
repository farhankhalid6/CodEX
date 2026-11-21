# CodEX — technical overview

A short but complete guide to what CodEX is, how it is built, which APIs and
services it uses, and how it is deployed.

> **Naming:** the product is **CodEX**. Infrastructure created earlier keeps its
> original `codeshare-*` names (Vercel project, Render service, ICR images,
> COS bucket, Supabase project, hosts). Environment variable names are also
> unchanged — they are a contract shared by the web app, realtime server,
> cleanup job and GitHub Actions.

---

## 1. What CodEX does

CodEX is a realtime collaborative code editor with an AI explainer, built for a
free, no-card cloud stack.

- Open a link and land in a **Monaco** editor; everyone in the room syncs through **Yjs**.
- Participants get **coloured cursors**, names and presence.
- The **Share dialog** mints viewer / commentor / editor links with a copy button.
- Signed-in participants get **live session chat** over the same WebSocket.
- There are anonymous expiring rooms and saved rooms.
- **Snapshots** give manual versions, restore and JSON download.
- The **AI side panel** explains a selection, finds bugs or suggests comments using
  IBM **watsonx.ai / Granite** — streamed, and **never applied to the document**.
  Code blocks keep their indentation and have Format/Copy buttons.
- **Pretty print** works in the editor and on AI code blocks.
- A signed-in **dashboard** searches your rooms and lets you copy, delete or fork.

Live deployment:

| Component            | URL / value                                         |
| -------------------- | --------------------------------------------------- |
| Web + API            | `https://codeshare-web-kappa.vercel.app`            |
| Realtime (WebSocket) | `wss://codeshare-realtime.onrender.com/ws`          |
| Web health           | `https://codeshare-web-kappa.vercel.app/api/health` |
| Realtime health      | `https://codeshare-realtime.onrender.com/health`    |

---

## 2. Architecture at a glance

```
Browser (Monaco + Yjs client)
   │
   ├── HTTPS ──► Vercel Hobby : Next.js web + API routes
   │                 │
   │                 ├──► Supabase (Postgres, Auth, RLS) — service role for writes
   │                 ├──► watsonx.ai (Granite, SSE streaming, IAM auth)
   │                 └──► IBM COS (snapshot JSON mirror)
   │
   └── WSS ────► Render Free : Yjs WebSocket server
                    └──► Supabase via service-role RPCs (debounced saves)

GitHub Actions: keepalive every 10 min • cleanup nightly • CI on push • IBM ICR images on demand
IBM Cloud: watsonx.ai Runtime/Studio • Cloud Object Storage • Container Registry (Code Engine optional, paid)
```

The web app does not hold room state. The single Render realtime process keeps one
`Y.Doc` per room in memory and persists it through Supabase RPCs.

---

## 3. Monorepo map

| Path                                                  | What it is                                               |
| ----------------------------------------------------- | -------------------------------------------------------- |
| `apps/web`                                            | Next.js 16 App Router UI + all `/api` route handlers     |
| `apps/realtime`                                       | Standalone `ws` server speaking the y-websocket protocol |
| `packages/shared`                                     | Zod schemas, constants, languages, room JWT helpers      |
| `supabase/migrations`                                 | Schema, RLS policies, service-role RPC functions         |
| `jobs/cleanup`                                        | One-shot maintenance job (expiry, retention, trimming)   |
| `scripts`                                             | Helper to list watsonx foundation models                 |
| `deploy`                                              | Free-stack runbook and optional Code Engine runbook      |
| `.github/workflows`                                   | CI, keepalive, cleanup, IBM image build                  |
| `Dockerfile.*`, `render.yaml`, `apps/web/vercel.json` | Container and platform configs                           |

Root npm workspaces: `apps/*`, `packages/*`, `jobs/*`. Node 22+ required.

---

## 4. Coding stack

### Web (`apps/web`)

| Technology                                   | Used for                                                    |
| -------------------------------------------- | ----------------------------------------------------------- |
| **Next.js 16** (App Router, Turbopack)       | Server components, route handlers, static/dynamic rendering |
| **React 19**                                 | UI                                                          |
| **TypeScript 5.9**                           | Types across every workspace                                |
| **Tailwind CSS 4**                           | Styling, light/dark themes                                  |
| **Monaco Editor 0.56**                       | The code editor, language services, minimap, diff-like UX   |
| **y-monaco / Yjs / y-websocket**             | Editor ↔ CRDT binding and realtime transport                |
| **Zod 4**                                    | Runtime validation of every API request and env config      |
| **jose 6**                                   | HS256 room tokens (shared package)                          |
| **@supabase/supabase-js**, **@supabase/ssr** | Database, auth, cookie sessions                             |
| **ibm-cos-sdk**                              | Snapshot mirror to IBM Cloud Object Storage                 |
| **Vitest 5**                                 | Unit tests                                                  |
| **Prettier 3**                               | Formatting                                                  |

### Realtime (`apps/realtime`)

Node `http` + `ws`, Yjs, `y-protocols`, `lib0`, Zod-validated config, Supabase
service-role client. One in-memory `Y.Doc` per room with:

- `Y.Text("content")` — the code
- `Y.Map("meta")` — room metadata
- awareness protocol — names, colours, remote selections
- an in-memory chat array (custom wire message, session-scoped)

### Shared (`packages/shared`)

Single source of truth for IDs, limits, language list, colour palette, Zod
schemas, `signRoomToken` / `verifyRoomToken`, `signShareToken` /
`verifyShareToken`, access levels and the chat wire codec. Both web and realtime
import it, which is why token and chat rules can never drift between them.

### Cleanup (`jobs/cleanup`)

Small Node job using the Supabase service role; supports `--dry-run` and exits
non-zero on any failure.

---

## 5. Data model and database security

Tables in `supabase/migrations/0001_schema.sql`:

| Table         | Purpose                                                                           |
| ------------- | --------------------------------------------------------------------------------- |
| `profiles`    | One row per Supabase auth user, created by a trigger                              |
| `rooms`       | Room ID, title, language, visibility, read-only slug, Yjs state (`bytea`), expiry |
| `snapshots`   | Saved versions with full Yjs state; cascade-deletes with the room                 |
| `ai_requests` | Rate-limit and cost accounting: actor, hashed IP, action, tokens, status          |

`0002_rls.sql` enables RLS on all four tables. Browser roles never receive
`rooms.ydoc_state` or `rooms.read_only_slug` through PostgREST. Column grants
restrict direct user-token access; the app normally uses the service role.

`0003_room_state.sql` defines six `SECURITY DEFINER` RPCs, revoked from
`public`/`anon`/`authenticated` and granted only to `service_role`:

- `get_room_state`, `save_room_state`
- `create_snapshot`, `get_snapshot`, `trim_room_snapshots`
- `ai_tokens_since`

State is encoded as base64 in RPC arguments to avoid PostgREST `bytea` issues.

---

## 6. Authentication and access control

- **Sign-in:** Supabase magic link only. `GET /auth/callback` exchanges the code
  for a session and sanitises the `next` redirect.
- **Room token:** HS256 JWT with `typ: "room"` and claims `sub`, `room`, `role`,
  optional `name` and `signedIn`; 2-hour TTL, minimum 32-character secret, minted
  by `POST /api/rooms/[slug]/token`. The client refreshes it before expiry.
- **Share link:** separate HS256 JWT with `typ: "share"` and claims `room`,
  `role` (viewer / commentor / editor); 30-day TTL, minted by
  `POST /api/rooms/[slug]/share` for editors and owners only. The room page and
  token route verify it; owner and read-only-key sessions take precedence.
- **Roles:** `owner`, `editor`, `commentor`, `viewer`. Only owner/editor may change
  code; chat works for every role but posting requires `signedIn: true`.
- **Decision point:** `resolveAccess()` in `lib/rooms.ts`:
  expired → denied; valid read-only slug → `viewer`; signed-in owner → `owner`;
  wrong `view` key never falls back to editor; public link without a key → `editor`.
  A verified share link then supplies the role when no stronger session exists.
- The realtime server verifies the same JWT with the same shared helper, so web
  and WebSocket cannot disagree about who may edit.

---

## 7. Realtime engine

- Upgrade path: `/ws/<room>?token=<jwt>`.
- Rejects: wrong origin (403, exact origin allowlist), bad token (401),
  unknown room (404), expired room (410), full room (429).
- Supabase access tokens are also accepted; user lookup is cached 5 minutes.
- Viewers and commentors may request sync state and broadcast awareness, but
  their document updates are dropped before touching the shared `Y.Doc`.
- Chat messages are a custom binary type (`4`), validated and broadcast to every
  connection; history replays on join and is discarded when the room is evicted.
- 30-second ping/pong heartbeat; 300 messages per 10 seconds per connection.
- Saves are debounced (7 s), written on last disconnect, on idle eviction
  (15 min) and on graceful shutdown.
- Client refreshes tokens every 90 min and when a hidden tab becomes visible.

Defaults: 250,000 text chars, 512 KiB per message, 25 connections per room.

---

## 8. AI explainer (watsonx.ai)

| Aspect        | Detail                                                                            |
| ------------- | --------------------------------------------------------------------------------- |
| Model         | `ibm/granite-4-h-small` (default)                                                 |
| Service       | watsonx.ai Runtime inference through a **deployment space** (`WATSONX_SPACE_ID`)  |
| Endpoint      | `/ml/v1/text/chat_stream` (or legacy `generation_stream` via `WATSONX_API_STYLE`) |
| Auth          | IAM token, cached until 60 s before expiry; `apikey` grant                        |
| Actions       | `explain`, `bugs`, `comments`                                                     |
| Transport     | Server-sent events: `delta`, `done`, `error`                                      |
| Parameters    | temperature 0.2, top-p 0.9, repetition penalty 1.05, max 900 new tokens           |
| Prompt safety | Selected code is wrapped in `<user_code>` and explicitly marked untrusted         |

Limits (defaults): 8,000 input chars, 12 requests per user / 20 per IP per
10-minute window, 250,000 tokens per UTC day. Each request writes an
`ai_requests` row (`pending` → `ok`/`error`/`rate_limited`). IP addresses are
salted SHA-256 hashes, never stored raw.

**No code path applies model output to the document.** Results only render in a
side panel with lightweight Markdown. The renderer preserves whitespace and
indented code runs, and every fenced block has Format/Copy buttons. The system
prompt now explicitly requires fenced code blocks with a language tag so
indentation survives streaming.

---

## 9. Snapshots, restore, library

- Supabase is the source of truth; `create_snapshot` / `get_snapshot` RPCs store
  full Yjs state as `bytea`.
- Newest 50 snapshots kept per room (trimmed on create and by the cleanup job).
- Optional COS mirror writes `rooms/<slug>/<snapshotId>.json` via `ibm-cos-sdk`.
  If COS is unconfigured, mirroring is skipped; a failed mirror is logged but
  never fails the Supabase snapshot.
- Download endpoint is COS-backed and returns the JSON as an attachment (503 if
  COS is not configured, 404 when the object is missing).
- Restore replaces the visible document content; it does not rewrite Yjs history.
- Dashboard searches server-side over the newest 60 rooms by title + code;
  supports copy link, open, delete and fork. Fork copies content and Yjs state
  into a new owner-owned room and rolls back if the state copy fails.

---

## 10. API reference

All routes are Node runtime; request bodies are validated with Zod.

| Method & path                                   | Auth                      | Purpose / notes                                                                                                 |
| ----------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `POST /api/rooms`                               | optional session          | Create room; anonymous rooms forced public-link with expiry; hashed-IP limit; returns slug, read-only slug, URL |
| `GET /api/rooms/[slug]`                         | session / view key        | Metadata + effective role; 410 if expired                                                                       |
| `PATCH /api/rooms/[slug]`                       | owner session             | Rename, change language or visibility                                                                           |
| `DELETE /api/rooms/[slug]`                      | owner session             | Delete room and cascade rows                                                                                    |
| `POST /api/rooms/[slug]/token`                  | room access               | Mint the 2-hour room JWT (`access` share token honored)                                                         |
| `POST /api/rooms/[slug]/share`                  | editor/owner              | Mint a 30-day signed viewer/commentor/editor link                                                               |
| `GET /api/rooms/[slug]/snapshots`               | room token                | List newest 60 version summaries                                                                                |
| `POST /api/rooms/[slug]/snapshots`              | editor/owner              | Create snapshot + optional COS mirror                                                                           |
| `GET /api/rooms/[slug]/snapshots/[id]`          | room token                | Fetch snapshot for restore                                                                                      |
| `GET /api/rooms/[slug]/snapshots/[id]/download` | room token                | Download COS JSON attachment                                                                                    |
| `POST /api/rooms/[slug]/fork`                   | signed-in + source access | Copy room into your account; viewers may fork                                                                   |
| `POST /api/ai`                                  | room token                | SSE stream from watsonx.ai                                                                                      |
| `GET /api/health`                               | public                    | `ok`, database probe, AI config, realtime URL, timestamp                                                        |
| `GET /health` (realtime)                        | public                    | Uptime, room and connection counts                                                                              |

Non-API pages: `/` (landing + create/join), `/login`, `/dashboard`, `/r/[slug]`,
`/auth/callback`, plus a proxy that refreshes Supabase cookies.

---

## 11. Deployment and automation

### Free, no-card production stack

| Layer           | Service                                             | Role                                 |
| --------------- | --------------------------------------------------- | ------------------------------------ |
| Web + API       | **Vercel Hobby** (`apps/web`, Git-linked to `main`) | Next.js serverless                   |
| Realtime        | **Render Free** (one service)                       | Yjs WebSocket server                 |
| Database + Auth | **Supabase Free**                                   | Postgres, magic-link auth, RLS       |
| Automation      | **GitHub Actions**                                  | CI, keepalive, cleanup, image builds |
| AI              | **IBM watsonx.ai**                                  | Granite inference                    |
| Storage         | **IBM Cloud Object Storage**                        | Snapshot mirror                      |
| Registry        | **IBM Container Registry** (`in.icr.io`)            | Built images, free                   |

Render's free instance idles after 15 minutes, so a GitHub Actions ping runs
**every 10 minutes**. Vercel and Supabase are also kept warm by health pings.
Only one Render service exists, protecting the 750 free instance-hours/month.

`NEXT_PUBLIC_*` values are inlined at build time — any change requires a Vercel
redeploy. Render's origin allowlist is an exact match on the Vercel host.
`ROOM_TOKEN_SECRET` must be identical on Vercel and Render or WebSocket upgrades
return 401.

### GitHub Actions

| Workflow         | Trigger               | Job                                                         |
| ---------------- | --------------------- | ----------------------------------------------------------- |
| `ci.yml`         | push to `main`, PR    | Shared build, typecheck, tests, realtime/cleanup/web builds |
| `keepalive.yml`  | every 10 min + manual | Ping web and realtime health URLs                           |
| `cleanup.yml`    | nightly + manual      | Expired rooms, AI retention, snapshot trimming              |
| `ibm-images.yml` | manual                | Build and push three images to `in.icr.io/codeshare`        |

### Containers

`Dockerfile.web`, `Dockerfile.realtime`, `Dockerfile.cleanup` build the three
images; web uses Next standalone output and bakes `NEXT_PUBLIC_*` build args.
Images verified in ICR: `codeshare-web`, `codeshare-realtime`, `codeshare-cleanup`
(tags `latest` and the commit SHA).

### Optional, paid

`deploy/code-engine.md` is a runbook for IBM Code Engine (web 0–2, realtime 1,
cleanup job + nightly cron). It was intentionally **not deployed** because Code
Engine requires a paid project. The free stack is the supported path.

---

## 12. Environment variables

Grouped by purpose (names unchanged; values live only in local `.env` and the
platform dashboards):

- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- **URLs:** `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_REALTIME_URL`, `REALTIME_ALLOWED_ORIGINS`
- **Tokens/hashing:** `ROOM_TOKEN_SECRET`, `IP_HASH_SALT`, `CRON_SECRET`
- **watsonx:** `WATSONX_API_KEY`, `WATSONX_URL`, `WATSONX_SPACE_ID` (or project ID), `WATSONX_MODEL_ID`, `WATSONX_API_VERSION`, `WATSONX_API_STYLE`, `WATSONX_MAX_NEW_TOKENS`
- **AI limits:** `AI_RATE_LIMIT_USER`, `AI_RATE_LIMIT_IP`, `AI_RATE_WINDOW_MINUTES`, `AI_MAX_INPUT_CHARS`, `AI_DAILY_TOKEN_BUDGET`
- **Ops:** `ROOM_CREATE_LIMIT_PER_HOUR`, `ANON_ROOM_TTL_DAYS`, `SNAPSHOT_KEEP_PER_ROOM`, `AI_REQUEST_RETENTION_DAYS`
- **COS:** `COS_BUCKET`, `COS_REGION`, `COS_ENDPOINT`, `COS_SERVICE_INSTANCE_ID`, `COS_API_KEY`
- **Realtime:** `PORT`, `MAX_TEXT_CHARS`, `MAX_MESSAGE_BYTES`, `MAX_CONNS_PER_ROOM`, `ROOM_IDLE_EVICT_MS`, `SAVE_DEBOUNCE_MS`, `LOG_LEVEL`

GitHub Actions secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY`, `IBM_CLOUD_API_KEY`, `IBM_CLOUD_REGION`,
`IBM_CLOUD_RESOURCE_GROUP`, `ICR_NAMESPACE`. Variables: `WEB_HEALTH_URL`,
`REALTIME_HEALTH_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SITE_URL`,
`NEXT_PUBLIC_REALTIME_URL`.

---

## 13. Verification performed

- Local: `npm run build`, `npm run typecheck`, `npm test` (29 tests), `npm run format:check`.
- Web health: `ok: true`, `database: true`, `aiConfigured: true`.
- Realtime health: `ok: true`, service `codeshare-realtime`.
- WebSocket: two clients synced a document; read-only room cleanup verified.
- Production smoke test: room created; `explain` (388 tokens), `bugs` (706),
  `comments` (201) all streamed `200`; snapshot created with `cosStored: true`;
  list and download returned `200` with matching content; temp room deleted.
- IBM image workflow run #3 succeeded in 5m 11s; three images pushed to ICR.

---

## 14. Known limits

- One realtime instance: horizontal scaling needs shared pub/sub (Redis/NATS).
- Snapshot restore replaces visible content, not Yjs history.
- No image upload or password rooms in this version; chat is session-scoped and in-memory.
- Monaco makes the editor bundle large, though workers are code-split.
- Supabase magic-link email rate limit observed at 2 emails/hour.
- Code Engine remains optional and paid; do not deploy it on the free stack.
