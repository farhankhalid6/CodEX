# CodEX + AI Explainer

A realtime collaborative code editor with an AI explainer, built for IBM Cloud.

Open a link and you land in a Monaco editor that syncs through Yjs. Everyone gets
coloured cursors and presence, the Share dialog hands out viewer / commentor /
editor links, signed-in participants get live session chat, saved rooms keep
version history, and a watsonx.ai side panel can explain a selection, look for
bugs, or suggest comments — without ever editing the document. Pretty print works
in the editor and on code blocks in AI answers, and the Run tab compiles and
executes the whole file or just the selection in a disposable sandbox.

```
Browser ──HTTPS──► Next.js web (apps/web) ──► Supabase Postgres + Auth
   │                     │
   │                     ├──► watsonx.ai (Granite, streaming SSE)
   │                     └──► CodEX runner / Piston API (compile + run, free)
   │
   └──WSS──► Realtime server (apps/realtime) ──► Supabase (service role)
                    Yjs rooms, awareness, debounced saves
```

## What is in the box

| Area        | Implementation                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------- |
| Editor      | Monaco, 22 languages, auto-detected on paste, pretty print, light/dark themes                        |
| Realtime    | `ws` server speaking the standard y-websocket protocol, Yjs CRDTs                                    |
| Workspace   | Private per-user drafts, branches, commits, push, pull requests and AI-gated merges                  |
| Presence    | Awareness names + colours, remote selections via `y-monaco`                                          |
| Access      | Owner / editor / commentor / viewer, signed room tokens, share dialog with 30-day access links       |
| Chat        | Session-scoped live chat over the same WebSocket, signed-in participants only                        |
| Persistence | Anonymous rooms with expiry, saved rooms, Yjs state in `bytea`                                       |
| Versions    | Manual snapshots, restore for every participant, newest 50 kept                                      |
| Library     | Dashboard with server-side search, copy links, delete, fork                                          |
| AI          | Granite chat streaming, explain / bugs / comments, read-only Monaco code blocks, never auto-applied  |
| Console     | Run file or selection on a CodEX runner or Piston: 53 languages, allowlisted packages, stdin, output |
| Safety      | Per-user + per-IP + daily token limits, prompt-injection framing, run rate limit                     |
| Ops         | Free Vercel + Render + Supabase stack, GitHub Actions keep-warm/cleanup                              |

## Repository layout

```
apps/web               Next.js 16 App Router, API routes, Monaco client
apps/realtime          Yjs WebSocket server (ws + y-protocols)
apps/runner            Piston-compatible runner with pinned npm/pip installs
packages/shared        Zod schemas, languages, room tokens, constants
jobs/cleanup           Expired rooms, old AI rows, snapshot trimming
docs                   Project PDF, presentation deck, technical overview
scripts                watsonx model lister
deploy                 Free-stack deployment runbook
.github/workflows      CI, keep-warm, cleanup
```

## Documentation

- [`docs/CodEX-project.pdf`](docs/CodEX-project.pdf) — short project document (what it is, how it works, how it was verified)
- [`docs/CodEX-presentation.pptx`](docs/CodEX-presentation.pptx) — 19-slide technical walkthrough
- [`docs/CodEX-tech-overview.md`](docs/CodEX-tech-overview.md) — long-form architecture notes
- [`deploy/free-stack.md`](deploy/free-stack.md) — the $0 deployment runbook

## Prerequisites

- Node.js 22 or newer (developed on Node 24)
- A Supabase project (Free tier is enough)
- watsonx.ai credentials for the AI panel
- No IBM Cloud paid account is needed: the default deployment uses Vercel Hobby,
  Render Free and GitHub Actions.

## 1. Install

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
```

Fill in at least:

```ini
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ROOM_TOKEN_SECRET=            # openssl rand -base64 48
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_BASE_PATH=        # optional sub-path, e.g. /codex; leave empty for root
NEXT_PUBLIC_REALTIME_URL=ws://localhost:8080/ws
REALTIME_ALLOWED_ORIGINS=http://localhost:3000
WATSONX_API_KEY=
WATSONX_SPACE_ID=          # deployment space backed by a watsonx.ai Runtime instance
WATSONX_MODEL_ID=ibm/granite-4-h-small
```

`ROOM_TOKEN_SECRET` must be at least 32 characters. The web app, realtime server
and cleanup job all read the same root `.env`. For watsonx.ai, use a deployment
space ID (`WATSONX_SPACE_ID`) so inference bills the associated Runtime instance;
`WATSONX_PROJECT_ID` is accepted only as a fallback for projects that already
have a WML service instance associated.

## 2. Set up Supabase

The public repo does not ship SQL migration files. Create the four tables, RLS
policies and six service-role RPCs described in the
[database security section](docs/CodEX-tech-overview.md#5-data-model-and-database-security)
of the technical overview. State is passed to the RPCs as base64 so `bytea`
values survive PostgREST.

In **Authentication → URL Configuration**, set the site URL to
`http://localhost:3000` for development and add
`http://localhost:3000/auth/callback` as a redirect URL. Magic-link sign-in is
the only auth method.

The app uses the service role for room writes and reads, so the browser never
sees `ydoc_state` or `read_only_slug` through PostgREST. RLS still applies to
anything that reaches Supabase directly with a user token.

## 3. Run locally

```bash
npm run build -w @codex/shared   # the other workspaces import its dist
npm run dev
```

`npm run dev` builds the shared package and starts both services:

- web: <http://localhost:3000>
- realtime: `ws://localhost:8080/ws` (health at <http://localhost:8080/health>)

The optional runner is a separate service: `npm run dev:runner` starts it on
<http://localhost:3001> with `/health`, `/runtimes` and `/execute`. Point
`RUNNER_API_URL` at it to install allowlisted npm and pip packages locally; the
public Piston API stays available as the fallback.

Open two browser windows on the same room to see cursors and presence.

## 4. Check the watsonx model

The default model is `ibm/granite-4-h-small`. Model availability depends on the
region and deployment space. List what your space can call:

```bash
npm run models:list
```

Set `WATSONX_MODEL_ID` to one of the returned ids.

The app uses the Chat API (`/ml/v1/text/chat_stream`) by default. Set
`WATSONX_API_STYLE=generation` to use the legacy text generation endpoint; IBM
is removing that API in March 2027, so prefer `chat`.

## 5. Snapshot storage in COS (optional)

Snapshots are mirrored to an IBM Cloud Object Storage bucket as
`rooms/<slug>/<snapshotId>.json`. Fill in all five COS variables from
`.env.example`: `COS_BUCKET`, `COS_REGION`, `COS_ENDPOINT`,
`COS_SERVICE_INSTANCE_ID` and `COS_API_KEY`. The web app reads them at runtime
from the server environment; they are **not** `NEXT_PUBLIC_*` values and must
not be baked into the web image.

If any COS variable is missing, mirroring is skipped and the download endpoint
returns `503`; local development works without COS. If a configured upload
fails, the error is logged but the snapshot is still created in Supabase. Room
members can download the mirrored JSON from
`GET /api/rooms/<slug>/snapshots/<id>/download`.

## 6. Deploy

The default is the free, no-card stack described in
[`deploy/free-stack.md`](deploy/free-stack.md):

1. Web + API run on Vercel Hobby from `apps/web`.
2. One realtime service runs on Render Free; a GitHub Actions ping every 10
   minutes keeps it below Render's 15-minute idle timeout.
3. Supabase Free stores rooms and auth. The web health ping also keeps the
   project from being paused for inactivity.
4. GitHub Actions runs the cleanup job daily.
5. Re-deploy Vercel after changing any `NEXT_PUBLIC_*` value — Next inlines them
   at build time.

Live endpoints for this deployment:

- Web + API: https://codeshare-web-kappa.vercel.app
- Realtime: `wss://codeshare-realtime.onrender.com/ws`
- Health: https://codeshare-web-kappa.vercel.app/api/health

> **Branding note:** the product is now **CodEX**. Deployed infrastructure
> identifiers created earlier — the Vercel project, Render service, COS bucket
> and Supabase project — deliberately keep their original `codeshare-*` names so
> this live deployment keeps working.

watsonx.ai and IBM COS remain part of the running app. Dockerfiles, the IBM image
workflow and the paid Code Engine runbook are no longer shipped. The supported
deployment is the free stack described above.

## Scripts

| Command                       | Purpose                                     |
| ----------------------------- | ------------------------------------------- |
| `npm run dev`                 | Shared build + web + realtime in watch mode |
| `npm run build`               | Build all four workspaces                   |
| `npm run typecheck`           | TypeScript across every workspace           |
| `npm test`                    | Unit tests (shared + web, 37 web tests)     |
| `npm run models:list`         | Print watsonx foundation model ids          |
| `npm run format`              | Format with Prettier                        |
| `npm run format:check`        | Check formatting without writing            |
| `npm run build -w @codex/web` | Production Next build                       |

## API surface

| Route                                           | Auth           | Purpose                                       |
| ----------------------------------------------- | -------------- | --------------------------------------------- |
| `POST /api/rooms`                               | optional       | Create a room (anonymous rooms always expire) |
| `GET/PATCH/DELETE /api/rooms/[slug]`            | cookie / owner | Read, rename, delete                          |
| `POST /api/rooms/[slug]/token`                  | room access    | Mint the 2-hour room JWT (`?access=` honored) |
| `POST /api/rooms/[slug]/share`                  | editor/owner   | Mint a 30-day signed access link              |
| `GET/POST /api/rooms/[slug]/snapshots`          | room token     | List and create versions                      |
| `GET /api/rooms/[slug]/snapshots/[id]`          | room token     | Fetch a version for restore                   |
| `GET /api/rooms/[slug]/snapshots/[id]/download` | room token     | Download the COS snapshot JSON                |
| `POST /api/rooms/[slug]/fork`                   | signed in      | Copy a room into your account                 |
| `POST /api/ai`                                  | room token     | SSE stream from watsonx                       |
| `POST /api/run`                                 | room token     | Compile + run on the configured runner        |
| `GET /api/runtimes`                             | public         | Language catalog and package allowlist        |
| `POST /api/git/ai-review`                       | editor token   | AI approve/reject Gate for a pull request     |
| `GET /api/health`                               | public         | Liveness + database + AI config               |

The realtime server exposes `GET /health` and upgrades at
`/ws/<room>?token=<room-jwt>`.

## How the realtime layer works

- The web app mints a short-lived HS256 room token with `sub`, `room`, `role`
  (owner / editor / commentor / viewer), an optional display name and a
  `signedIn` flag.
- Share links are separate signed JWTs (`typ: "share"`) that carry only the room
  and the chosen access level. They last 30 days and are exchanged for a room
  token when opened; owner and read-only-key sessions take precedence.
- The realtime server verifies the token, loads the room through
  `get_room_state`, and speaks the standard y-websocket wire format
  (`y-protocols/sync` + awareness). Stock `y-websocket` clients work.
- Viewers and commentors may request state and broadcast presence, but their
  document updates are dropped before they reach the shared `Y.Doc`.
- Chat uses a custom binary message on the same socket. It is kept in memory for
  the life of the room, replays recent messages on join, and only accepts posts
  from tokens with `signedIn: true`.
- Changes are debounced (7 s) and written through `save_room_state`, which
  accepts base64 to avoid PostgREST's `bytea` encoding quirks.
- When the last participant leaves, the room is saved and evicted after 15
  minutes of inactivity.

## Git-style workspace

Editors work in a private draft by default. The draft lives in that browser's
localStorage and is never written to the shared Yjs document, the realtime
server or Supabase. Switching to Shared shows the live room document.

The Git panel adds a small Git-like workflow over the room:

- **Pull** copies the live shared code into the private draft.
- **Commit** records a private snapshot with a message and hash.
- **Checkout** loads an existing branch into the private draft. **Delete** removes
  a branch while keeping its commit history; branches used by open PRs are protected.
- **Cherry-pick** copies a published commit into the current branch as a new local
  commit. Push it when you are ready to publish.
- **Push** publishes that snapshot to a branch and notifies the room. Pushing
  `main` updates the shared document directly, and pushing a PR source branch
  refreshes the PR head.
- **Open PR** proposes a pushed feature branch against `main` and saves the shared
  code as the merge base.
- **Rebase onto shared** three-way merges newer shared code into the PR and
  creates a new published commit. Conflicting edits produce a conflict editor;
  publishing a resolution also resets AI approval.
- **Review with AI** asks watsonx to approve or reject the diff. The model only
  returns a decision and reasons; it never edits code.
- **Merge** is blocked unless the PR is AI-approved, free of conflicts and the
  shared code still matches the PR base hash. Merging writes the three-way merge
  result to the shared document and notifies everyone.

Branch heads, commits, pull requests and notifications are stored in the shared
Yjs `git` map. Commit snapshots stay private until push; published commits carry
their code so other participants can review and merge them.

## Pretty print and the run console

**Format** is a conservative whitespace-only formatter (`apps/web/lib/format-code.ts`).
It re-indents braces and brackets, keeps preprocessor directives at column 0,
and never merges, reorders or deletes lines. Lines inside multi-line strings are
left byte-for-byte untouched, so the result always maps back onto the original
document. The same formatter powers the editor's Format button and the Format
toggle on fenced code blocks in AI answers.

**AI code blocks** render in a read-only Monaco instance with line numbers,
syntax colours and horizontal scrolling. The Format button swaps between the
model's original fence and the formatted version; Copy copies the visible text.
No AI output can be applied to the document — there is no code path for it.

**Run** (`POST /api/run`) executes the whole file or the current selection. It
takes optional stdin and returns stdout, stderr, compiler output, exit code and
duration. Requests are authenticated with the same room token as the editor,
limited per actor + hashed IP (10 runs/minute), capped at 100,000 source
characters and 24,000 output characters, and time out after 25 seconds.

Execution uses a primary runner and a fallback. `RUNNER_API_URL` is the primary
Piston-compatible endpoint; `RUNNER_FALLBACK_URL` defaults to the free public
Piston API. If the primary has no runtime for a language, is busy or is down,
the web app retries the fallback and reports which runner answered. The console
resolves concrete versions from each runner's `/runtimes` endpoint, and
`GET /api/runtimes` exposes the merged catalog.

Packages are managed by a backend allowlist rather than by the browser. Selecting
npm, pip, Maven, crates.io, Go module, RubyGems or other allowlisted packages adds
pinned manifests to the run request and shows the selected versions in the
result. The self-hosted `apps/runner` prototype validates those manifests against
its own allowlist, regenerates pinned `package.json` / `requirements.txt` files,
installs them in a temporary workspace and deletes the workspace afterwards. It
handles Node.js, TypeScript and shell locally, plus Python when `python3` is
installed; all other catalog languages come from the fallback runner. A shared `RUNNER_API_TOKEN` can protect
the runner, and the secret is never logged or sent to fallback endpoints.

Two details worth knowing:

- Java is submitted as `prog.java`. `javac` refuses a top-level `public` type
  whose name differs from the file name, so the route drops that modifier at
  brace depth 0 (ignoring strings, comments and text blocks) and returns a
  `note` that the console displays. Nested `public` types are untouched.
- The sandbox is a shared third-party service. Treat the console as a teaching
  aid, not a place for secrets or private data.

## Security notes

- Room JWTs are scoped to one room and expire after two hours; the client
  refreshes them before they lapse.
- The AI route treats selected code as untrusted data. The system prompt tells
  the model to ignore instructions inside `<user_code>`.
- AI results are streamed into a side panel. There is no code path that applies
  model output to the document.
- Console runs are authenticated with the room token, rate-limited, and executed
  outside the app on the configured runner. Output is returned only to the
  requester; nothing is written to the room or to Supabase.
- AI merge review treats the proposed code as untrusted data and only returns an
  approve/reject decision. It never writes to the shared document.
- Rate limits are enforced from `ai_requests` rows: per actor, per hashed IP and
  a daily token budget. IPs are salted hashes, never stored raw.
- Anonymous rooms are deleted by the cleanup job after `expires_at`.
- The service role key is server-only. Never expose it through a
  `NEXT_PUBLIC_*` variable.

## Known limits

- One realtime instance at student scale. Rooms are in memory, so horizontal
  scaling needs a shared pub/sub layer (Redis, NATS) first.
- Snapshot restore replaces the visible document content; it does not rewrite
  Yjs history.
- Image uploads and password-protected rooms from the original prototype were
  intentionally not ported. Signed access links and private rooms cover the
  same teaching workflow.
- The fallback is a free shared Piston runner: it can be busy or briefly
  unavailable, and it may not preinstall every allowlisted package. The
  self-hosted runner is a prototype on a free host: no hardening, no persistent
  caches and no interactive programs; it keeps a 40-second install cap, a
  10-second run cap and a 25-second web timeout.
- Format is intentionally conservative. It fixes indentation but does not
  re-wrap long lines, split one-liners, or restyle code the way a language
  specific formatter would.
- The editor bundle is large because Monaco ships its language services. The
  workers are code-split, so the first paint is not blocked by them.
