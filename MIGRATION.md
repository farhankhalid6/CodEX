# Migrating from the Cloudflare Worker prototype

The original prototype (`index.html` + `index.js` in the parent directory) was a
single Cloudflare Worker with a Durable Object per room. The new project keeps
the product ideas and replaces the runtime.

## Architecture mapping

| Old prototype                                                          | New project                                                           |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Cloudflare Worker `fetch` handler                                      | Next.js App Router routes in `apps/web/app/api`                       |
| Durable Object per room                                                | `RoomManager` in `apps/realtime/src/rooms.ts` (in-memory Yjs room)    |
| Durable Object storage (`storage.put`)                                 | Supabase `rooms.ydoc_state` + `content_text`                          |
| Custom JSON WebSocket messages (`join`, `init`, `edit`, `presence`, …) | Standard y-websocket binary protocol (`y-protocols/sync` + awareness) |
| Client-side Monaco from a CDN                                          | `monaco-editor` bundled by Next, workers code-split                   |
| Manual diff/patch of full text                                         | Yjs CRDT updates; concurrent edits merge                              |
| Worker-issued room password                                            | Private rooms + read-only link slugs                                  |
| No accounts                                                            | Supabase magic-link auth, `profiles`, `rooms.owner_id`                |
| No versions                                                            | `snapshots` table + restore panel                                     |
| No AI                                                                  | watsonx.ai Granite streaming in a side panel                          |
| Cloudflare KV / DO alarms                                              | `jobs/cleanup` on a Code Engine cron subscription                     |

## Feature-by-feature

| Feature                      | Status                  | Notes                                                                          |
| ---------------------------- | ----------------------- | ------------------------------------------------------------------------------ |
| Create room + share link     | Ported                  | `POST /api/rooms`, `/r/<slug>`                                                 |
| Live code sync               | Replaced                | Yjs instead of full-document broadcasts                                        |
| Coloured cursors / presence  | Ported                  | `y-monaco` + awareness, avatar stack                                           |
| Language picker              | Ported                  | 22 Monaco language ids, shared through `Y.Map`                                 |
| Language auto-detect         | Ported                  | `detectLanguage()` in `packages/shared`                                        |
| Light/dark themes            | Ported                  | Same palette, `ThemeToggle`, Monaco themes                                     |
| Reconnect status             | Ported                  | `Live` / `Syncing` / `Reconnecting` chip                                       |
| Download file                | Ported                  | Extension chosen from the language                                             |
| Read-only links              | Replaced password rooms | `/r/<slug>?view=<read_only_slug>`                                              |
| Room password                | Not ported              | Private rooms restrict editing to the owner; the read-only link covers sharing |
| Chat sidebar                 | Not ported              | Out of scope for the AI side panel                                             |
| Image upload / view zones    | Not ported              | No object storage dependency in the core flow                                  |
| Live HTML preview            | Not ported              | Could be added as a separate panel                                             |
| Local-only mode              | Not ported              | Anonymous rooms already require no account                                     |
| Save/load to browser storage | Replaced                | Postgres persistence + dashboard                                               |
| Fork / duplicate room        | Added                   | `POST /api/rooms/[slug]/fork`                                                  |
| Version snapshots            | Added                   | Save, list, restore                                                            |
| Searchable library           | Added                   | `/dashboard?q=`                                                                |
| AI explainer                 | Added                   | Explain / find bugs / add comments                                             |

## Wire protocol

The old client sent JSON frames such as:

```json
{ "type": "edit", "content": "..." }
```

The new client speaks the y-websocket binary protocol:

```
0  sync       step1 / step2 / update
1  awareness  cursor + user state
3  query awareness
```

The server is `apps/realtime/src/protocol.ts`. It deliberately implements the
standard protocol instead of a custom one so the stock `y-websocket` browser
provider works, and so the server can be replaced by any compatible provider
later.

Read-only handling is the one place where the server is opinionated: a viewer's
sync updates are dropped before they reach the shared `Y.Doc`, while awareness
messages still flow.

## Data model changes

Old Durable Object storage held a room object with content, language, password,
images and chat. The new schema splits that into:

- `profiles` — one row per auth user, auto-created by a trigger.
- `rooms` — title, language, visibility, read-only slug, `ydoc_state`,
  `content_text`, expiry and owner.
- `snapshots` — full Yjs state plus plain text, capped at 50 per room.
- `ai_requests` — rate-limit and cost audit trail; no prompt or answer text is
  stored.

`ydoc_state` is `bytea`. PostgREST returns `bytea` as a hex string, so the
service-role RPCs in `0003_room_state.sql` accept and return base64 instead. The
browser never receives either column.

## Auth changes

| Old                                 | New                                                                                                |
| ----------------------------------- | -------------------------------------------------------------------------------------------------- |
| No identity                         | Supabase magic link                                                                                |
| Room password in the Durable Object | `visibility = 'private'` + owner-only edits                                                        |
| Anyone with the URL can edit        | `public-link` rooms allow link editors; `private` rooms allow the owner and read-only link holders |
| No tokens                           | HS256 room JWT, 2-hour TTL, minted by the web app                                                  |

The realtime server accepts either a room JWT or a Supabase access token. The
room JWT is the normal path because it also covers anonymous rooms and read-only
links.

## Migrating existing rooms

There is no automatic import from Durable Object storage. If you need to keep a
snippet:

1. Open the old room and copy the code (or use the old download button).
2. Create a room in the new app.
3. Paste the code. The language picker or auto-detect handles the rest.
4. Save a version if you want a checkpoint before editing.

Old chat messages and uploaded images are not imported.

## Intentional scope cuts

- **No chat.** The side panel is for AI answers; presence covers “who is here”.
- **No images.** Keeps the core deploy free of object storage and image
  sanitisation work.
- **No live preview.** Monaco plus a download button is enough for the teaching
  workflow; a preview panel is a clean follow-up.
- **No room passwords.** A password on a shared link adds friction without
  identity. Private rooms plus a read-only link are clearer.
- **No horizontal realtime scaling.** Rooms are in memory by design at student
  scale. A shared pub/sub layer is the next step if you need more than one
  instance.

## Where to look first

- Realtime room lifecycle: `apps/realtime/src/rooms.ts`
- Wire protocol: `apps/realtime/src/protocol.ts`
- Access rules: `apps/web/lib/rooms.ts` (`resolveAccess`)
- Editor binding: `apps/web/app/r/[slug]/room-client.tsx`
- AI safety prompt: `apps/web/lib/ai-prompt.ts`
- watsonx streaming: `apps/web/lib/watsonx.ts`
- Schema and RPCs: `supabase/migrations/`
