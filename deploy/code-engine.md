# Deploying to IBM Code Engine

> This is an **optional paid path**. Code Engine cannot create a project on a
> trial IBM Cloud account. For a free, no-card deployment, use the
> [free stack runbook](free-stack.md) instead.

This runbook deploys three resources into one Code Engine project:

| Resource             | Kind                    | Scale    | Purpose                                        |
| -------------------- | ----------------------- | -------- | ---------------------------------------------- |
| `codeshare-web`      | application             | 0–2      | Next.js UI + API routes                        |
| `codeshare-realtime` | application             | **1–1**  | Yjs WebSocket server                           |
| `codeshare-cleanup`  | job + cron subscription | one-shot | Expired rooms, AI retention, snapshot trimming |

The realtime server keeps rooms in memory, so it must stay at exactly one
instance. Scaling it out without a shared pub/sub layer would split rooms across
instances.

## 1. Prerequisites

- IBM Cloud CLI with the Code Engine plugin:
  ```bash
  ibmcloud plugin install code-engine
  ibmcloud plugin install container-registry
  ```
- A resource group and a region. This deployment targets `in-che` and the
  `Default` resource group.
- A paid IBM Cloud account. Trial accounts reject Code Engine project creation
  with `this action requires a paid account`.
- A Container Registry namespace in `in.icr.io`. Create one if needed:
  ```bash
  ibmcloud cr region-set in-che
  ibmcloud cr namespace-add codeshare
  ```
- Supabase migrations applied (see the main README).
- A watsonx.ai deployment space with a Runtime instance attached, plus an API
  key. A bare project is not sufficient for inference.
- Optional: an IBM Cloud Object Storage bucket for snapshot mirrors, with a
  service credential (API key + service instance ID) that can write to it.

## 2. Create the Code Engine project

```bash
ibmcloud login --sso
ibmcloud target -r in-che -g Default
ibmcloud ce project create --name codeshare
ibmcloud ce project select --name codeshare
```

## 3. Build and push images

From the repository root:

```bash
ibmcloud cr region-set in-che
ibmcloud cr login

TAG=v1
REGISTRY=in.icr.io/codeshare

docker build -f Dockerfile.realtime -t $REGISTRY/codeshare-realtime:$TAG .
docker build -f Dockerfile.cleanup  -t $REGISTRY/codeshare-cleanup:$TAG .

# The web image needs the public URLs baked in. See step 5 for the values.
docker build -f Dockerfile.web \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="https://inuehwgyofqmgxcxddzk.supabase.co" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="YOUR-ANON-KEY" \
  --build-arg NEXT_PUBLIC_SITE_URL="https://codeshare-web.<subdomain>.in-che.codeengine.appdomain.cloud" \
  --build-arg NEXT_PUBLIC_REALTIME_URL="wss://codeshare-realtime.<subdomain>.in-che.codeengine.appdomain.cloud/ws" \
  -t $REGISTRY/codeshare-web:$TAG .

docker push $REGISTRY/codeshare-realtime:$TAG
docker push $REGISTRY/codeshare-cleanup:$TAG
docker push $REGISTRY/codeshare-web:$TAG
```

`NEXT_PUBLIC_*` values are inlined by `next build`. Rebuild and repush the web
image whenever one of them changes.

## 4. Create the environment secret

Start from `.env.example`, fill it in, and save it outside the repository (for
example `../codeshare.production.env`). At minimum:

```ini
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
ROOM_TOKEN_SECRET=...                 # at least 32 characters, identical on web + realtime
NEXT_PUBLIC_SITE_URL=https://codeshare-web.<subdomain>.in-che.codeengine.appdomain.cloud
NEXT_PUBLIC_REALTIME_URL=wss://codeshare-realtime.<subdomain>.in-che.codeengine.appdomain.cloud/ws
REALTIME_ALLOWED_ORIGINS=https://codeshare-web.<subdomain>.in-che.codeengine.appdomain.cloud
WATSONX_API_KEY=...
WATSONX_SPACE_ID=...               # deployment space backed by a Runtime instance
WATSONX_MODEL_ID=ibm/granite-4-h-small
WATSONX_API_VERSION=2025-02-11
WATSONX_API_STYLE=chat
AI_RATE_LIMIT_USER=12
AI_RATE_LIMIT_IP=20
AI_RATE_WINDOW_MINUTES=10
AI_DAILY_TOKEN_BUDGET=250000
ROOM_CREATE_LIMIT_PER_HOUR=20
MAX_TEXT_CHARS=250000
MAX_MESSAGE_BYTES=524288
MAX_CONNS_PER_ROOM=25
ROOM_IDLE_EVICT_MS=900000
SAVE_DEBOUNCE_MS=7000
LOG_LEVEL=info
ANON_ROOM_TTL_DAYS=7
SNAPSHOT_KEEP_PER_ROOM=50
AI_REQUEST_RETENTION_DAYS=90
IP_HASH_SALT=...                      # any long random string
# Optional snapshot mirror (web app only). Runtime secrets, not NEXT_PUBLIC_*.
COS_BUCKET=your-snapshot-bucket
COS_REGION=your-cos-region
COS_ENDPOINT=https://s3.in-che.cloud-object-storage.appdomain.cloud
COS_SERVICE_INSTANCE_ID=...
COS_API_KEY=...
```

`WATSONX_SPACE_ID` must point to a deployment space that has a watsonx.ai Runtime
instance attached. A bare watsonx.ai project returns
`no_associated_service_instance_error` even when it appears in Prompt Lab. Keep
`WATSONX_PROJECT_ID` only as a fallback for projects that already have a WML
service instance associated.

The COS variables are server-side runtime values for `codeshare-web`. They are
not build arguments and must never be prefixed with `NEXT_PUBLIC_`; changing
them does not require rebuilding the web image, only updating the secret and
updating/restarting the application. If they are absent, snapshot mirroring is
skipped and snapshot downloads return `503`.

Create the secret:

```bash
ibmcloud ce secret create --name codeshare-env --from-env-file ../codeshare.production.env
```

Later updates replace the secret contents:

```bash
ibmcloud ce secret update --name codeshare-env --from-env-file ../codeshare.production.env
```

## 5. Deploy the realtime server first

```bash
ibmcloud ce application create \
  --name codeshare-realtime \
  --image in.icr.io/codeshare/codeshare-realtime:v1 \
  --port 8080 \
  --min-scale 1 \
  --max-scale 1 \
  --concurrency 50 \
  --cpu 0.5 \
  --memory 1G \
  --env-from-secret codeshare-env

ibmcloud ce application get --name codeshare-realtime --output url
```

Copy the URL and set:

```ini
NEXT_PUBLIC_REALTIME_URL=wss://<realtime-url-host>/ws
```

Code Engine terminates TLS for you, so the public scheme is `wss://`; the
container still listens on plain HTTP/WebSocket port 8080.

WebSocket connections can be closed by the platform after a long idle period.
The stock y-websocket provider reconnects with backoff, and the room token is
refreshed before it expires.

## 6. Deploy the web app

Make sure the web image was built with the final `NEXT_PUBLIC_SITE_URL` and
`NEXT_PUBLIC_REALTIME_URL` from steps 4–5.

```bash
ibmcloud ce application create \
  --name codeshare-web \
  --image in.icr.io/codeshare/codeshare-web:v1 \
  --port 3000 \
  --min-scale 0 \
  --max-scale 2 \
  --cpu 1 \
  --memory 2G \
  --env-from-secret codeshare-env

ibmcloud ce application get --name codeshare-web --output url
```

Set `NEXT_PUBLIC_SITE_URL` and `REALTIME_ALLOWED_ORIGINS` to the returned web
URL (the exact origin, including scheme, no trailing slash), update the secret,
then rebuild the web image and update the app so the new inlined values apply:

```bash
ibmcloud ce secret update --name codeshare-env --from-env-file ../codeshare.production.env
# rebuild + push codeshare-web with the final build args
ibmcloud ce application update --name codeshare-web \
  --image in.icr.io/codeshare/codeshare-web:v2 --wait
```

Check both health endpoints:

```bash
curl https://<web-host>/api/health
curl https://<realtime-host>/health
```

`/api/health` reports database reachability and whether watsonx is configured.
The realtime health endpoint reports room and connection counts.

## 7. Create the cleanup job and cron subscription

```bash
ibmcloud ce job create \
  --name codeshare-cleanup \
  --image in.icr.io/codeshare/codeshare-cleanup:v1 \
  --cpu 0.5 \
  --memory 1G \
  --env-from-secret codeshare-env

# Run it once manually.
ibmcloud ce jobrun submit --name codeshare-cleanup-first --job codeshare-cleanup

# Every day at 03:00 UTC.
ibmcloud ce subscription cron create \
  --name codeshare-cleanup-nightly \
  --destination-type job \
  --destination codeshare-cleanup \
  --schedule '0 3 * * *'
```

The job prints a JSON summary and exits non-zero if any step fails. It is safe
to run more than once.

## 8. Supabase auth settings

In **Authentication → URL Configuration**:

- Site URL: `https://<web-host>`
- Redirect URLs: `https://<web-host>/auth/callback`

If you use a custom domain, add both the Code Engine hostname and the custom
domain as redirect URLs, and update `NEXT_PUBLIC_SITE_URL` and
`REALTIME_ALLOWED_ORIGINS` before rebuilding.

## 9. CI/CD

`.github/workflows/ci.yml` runs typecheck, tests and all four builds on every
push and pull request.

`.github/workflows/deploy.yml` is manual (`workflow_dispatch`). Configure:

**Repository variables**

| Name                       | Example                    |
| -------------------------- | -------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://abcd.supabase.co` |
| `NEXT_PUBLIC_SITE_URL`     | `https://<web-host>`       |
| `NEXT_PUBLIC_REALTIME_URL` | `wss://<realtime-host>/ws` |

**Repository secrets**

| Name                            | Purpose                                  |
| ------------------------------- | ---------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key baked into the web image |
| `IBM_CLOUD_API_KEY`             | CLI login                                |
| `IBM_CLOUD_REGION`              | e.g. `us-south`                          |
| `IBM_CLOUD_RESOURCE_GROUP`      | e.g. `Default`                           |
| `ICR_NAMESPACE`                 | Container Registry namespace             |
| `CODE_ENGINE_PROJECT`           | `codeshare`                              |

The workflow builds and pushes all three images, then updates the two
applications and the cleanup job. It assumes the resources from steps 5–7
already exist.

## Troubleshooting

| Symptom                                           | Likely cause                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Web loads but the editor stays “Connecting”       | `NEXT_PUBLIC_REALTIME_URL` is wrong or the web origin is missing from `REALTIME_ALLOWED_ORIGINS`  |
| `401` on the WebSocket upgrade                    | `ROOM_TOKEN_SECRET` differs between web and realtime                                              |
| `404` on upgrade                                  | URL path is missing `/ws`                                                                         |
| AI returns `503`                                  | `WATSONX_API_KEY` or `WATSONX_SPACE_ID` (or fallback `WATSONX_PROJECT_ID`) missing on the web app |
| AI returns `no_associated_service_instance_error` | `WATSONX_SPACE_ID` is not backed by a watsonx.ai Runtime instance                                 |
| AI returns a model error                          | Model id is not available in that region/space; run `npm run models:list`                         |
| Snapshot download returns `503`                   | COS variables are missing from the web app's runtime secret                                       |
| Snapshot download returns `404`                   | No object at `rooms/<slug>/<snapshotId>.json` in the configured bucket                            |
| Rooms disappear after a while                     | Expected for anonymous rooms: `expires_at` passed and the cleanup job removed them                |
| Realtime restarts lose cursors                    | Expected: presence is in memory; documents are saved in Postgres                                  |
| Web build has old URLs                            | `NEXT_PUBLIC_*` is inlined; rebuild the image, then update the app                                |

## Cost notes

- Keep `codeshare-web` at `min-scale 0` so it scales to zero when idle.
- Keep `codeshare-realtime` at `min-scale 1`; scale-to-zero would drop live
  sessions.
- The cleanup job runs for a few seconds per day.
- watsonx usage is bounded by `AI_DAILY_TOKEN_BUDGET`, per-user and per-IP limits.
