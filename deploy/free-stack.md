# Free deployment (no credit card)

This is the recommended deployment path. It uses only free tiers and does not
need an IBM Cloud paid account or Code Engine.

| Piece     | Host                 | Free tier detail                                                    |
| --------- | -------------------- | ------------------------------------------------------------------- |
| Web + API | Vercel Hobby         | Next.js serverless functions, 300 s max duration, no card required  |
| Realtime  | Render Free web svc  | 0.1 CPU / 512 MB, one instance, 750 free instance-hours/month       |
| Database  | Supabase Free        | Postgres + Auth; pings from GitHub Actions keep the project active  |
| Cleanup   | GitHub Actions       | Daily scheduled job, free on public repos (private still fits 2k m) |
| Keep-warm | GitHub Actions       | HTTP pings every 10 min, below Render's 15 min idle timeout         |
| AI + COS  | Existing IBM service | watsonx.ai + IBM COS credentials you already created                |

Render Free spins a service down after 15 minutes without inbound HTTP or
WebSocket traffic. The keep-warm workflow sends a request every 10 minutes, so a
single realtime instance stays up. One service running all month uses about 730
of the 750 included free instance-hours. **Do not add a second Render service**;
that would exceed the monthly hour allowance.

This is a hobby/demo setup, not a production SLA. A delayed cron run can still
cause a cold start (about one minute); y-websocket reconnects automatically.

## IBM services kept

The free stack still uses IBM where an always-free IBM plan can do the job:

| IBM service                  | Role                                             |
| ---------------------------- | ------------------------------------------------ |
| watsonx.ai Runtime + Studio  | AI explainer inference (`WATSONX_SPACE_ID`)      |
| IBM Cloud Object Storage     | Snapshot mirror and authenticated downloads      |
| IBM Cloud Container Registry | Optional image store for the three Docker images |

Code Engine is not available on a trial account, and IBM Cloud Functions is no
longer in IBM's always-free catalog, so neither can host the running app. Using
Supabase Free for Postgres/Auth and Vercel/Render for compute avoids replacing
the app's SQL, RLS and WebSocket protocol with a different IBM service.

## 1. Prepare the repository

Push `main` to GitHub. The repo contains no secrets. A public repo keeps GitHub
Actions completely unlimited; a private repo also fits within the free 2,000
minutes/month because the keep-warm job is short.

Apply the three Supabase migrations in order (`supabase/migrations/0001…0003`)
to your existing Supabase project.

## 2. Deploy the realtime service on Render

Render reads `render.yaml` from the repo root.

1. Sign in to Render with GitHub and choose **New → Blueprint**.
2. Select this repository and `main`. Render will create one web service named
   `codeshare-realtime`.
3. Fill the `sync: false` values:

   | Variable                    | Value                                                                  |
   | --------------------------- | ---------------------------------------------------------------------- |
   | `SUPABASE_URL`              | `https://<project-ref>.supabase.co`                                    |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key                                              |
   | `ROOM_TOKEN_SECRET`         | Same 32+ char secret used by the web app                               |
   | `REALTIME_ALLOWED_ORIGINS`  | `https://codeshare-web-kappa.vercel.app` (update after Vercel deploys) |

   `NODE_ENV=production` and `NODE_VERSION=22` come from the blueprint. Render
   supplies `PORT` automatically.

4. Deploy. The health endpoint is `https://codeshare-realtime.onrender.com/health`.
   The first boot can take about a minute.

The realtime URL used by browsers is:

```text
wss://codeshare-realtime.onrender.com/ws
```

If Render gives your service a different hostname, use that hostname everywhere
below.

## 3. Deploy the web app on Vercel

1. In Vercel, **Add New → Project** and import the repository.
2. Set **Root Directory** to `apps/web`. Vercel will find `apps/web/vercel.json`,
   which installs the monorepo lockfile, builds `@codeshare/shared`, then builds
   Next.js.
3. Use project name `codeshare-web` so the host is predictable. Add these
   environment variables:

   **Build-time / public**

   | Variable                        | Value                                      |
   | ------------------------------- | ------------------------------------------ |
   | `NEXT_PUBLIC_SUPABASE_URL`      | `https://<project-ref>.supabase.co`        |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key                          |
   | `NEXT_PUBLIC_SITE_URL`          | `https://codeshare-web-kappa.vercel.app`   |
   | `NEXT_PUBLIC_REALTIME_URL`      | `wss://codeshare-realtime.onrender.com/ws` |

   `NEXT_PUBLIC_*` values are inlined during `next build`. After changing one,
   redeploy the Vercel project.

   **Runtime / secret**

   | Variable                    | Value                                             |
   | --------------------------- | ------------------------------------------------- |
   | `SUPABASE_URL`              | Same as `NEXT_PUBLIC_SUPABASE_URL`                |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key                         |
   | `ROOM_TOKEN_SECRET`         | Same secret as Render                             |
   | `WATSONX_API_KEY`           | watsonx.ai IAM key                                |
   | `WATSONX_SPACE_ID`          | Deployment space with a Runtime instance attached |
   | `WATSONX_MODEL_ID`          | `ibm/granite-4-h-small`                           |

   Optional runtime values: `WATSONX_URL`, `WATSONX_API_VERSION`,
   `WATSONX_API_STYLE`, `WATSONX_MAX_NEW_TOKENS`, `IP_HASH_SALT`, the
   `AI_*`/`ROOM_CREATE_LIMIT_PER_HOUR` limits, and the five `COS_*` snapshot
   variables. See `.env.example` for defaults. COS variables are server-only;
   never prefix them with `NEXT_PUBLIC_`.

4. Deploy. The health endpoint is `https://codeshare-web-kappa.vercel.app/api/health`.

## 4. Finish the cross-service settings

- In Render, set `REALTIME_ALLOWED_ORIGINS` to the exact Vercel origin, with no
  trailing slash. For multiple preview hosts, use a comma-separated list. A
  browser upgrade from any other origin is rejected with `403`.
- In Supabase **Authentication → URL Configuration**:
  - Site URL: `https://codeshare-web-kappa.vercel.app`
  - Redirect URLs: `https://codeshare-web-kappa.vercel.app/auth/callback`
- If your Vercel host is not exactly `codeshare-web.vercel.app`, update both
  services and all three locations above.

## 5. Configure GitHub Actions

The keep-warm and cleanup workflows need these repository settings:

**Variables**

| Name                  | Value                                               |
| --------------------- | --------------------------------------------------- |
| `WEB_HEALTH_URL`      | `https://codeshare-web-kappa.vercel.app/api/health` |
| `REALTIME_HEALTH_URL` | `https://codeshare-realtime.onrender.com/health`    |

**Secrets**

| Name                        | Value                     |
| --------------------------- | ------------------------- |
| `SUPABASE_URL`              | Same Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Same service-role key     |

`.github/workflows/keepalive.yml` pings both endpoints every 10 minutes.
`.github/workflows/cleanup.yml` runs the cleanup job daily at 03:00 UTC and can
also be started manually.

`.github/workflows/ibm-images.yml` is optional and manual only. It builds the
three Docker images and pushes them to your existing ICR namespace using the
free Container Registry Lite plan, so the IBM artifacts remain available if you
later move to a billable Code Engine account. It needs these extra repository
secrets: `IBM_CLOUD_API_KEY`, `IBM_CLOUD_REGION`, `IBM_CLOUD_RESOURCE_GROUP` and
`ICR_NAMESPACE`. The web image also uses the same `NEXT_PUBLIC_*` variables and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` secret listed above. If your IBM Cloud CLI is
still logged in with the wrong identity, restore access first with
`ibmcloud login --sso` using the original university IBMid, or ask the account
owner to add the Gmail IBMid as an IAM collaborator.

## 6. Verify

```bash
curl https://codeshare-web-kappa.vercel.app/api/health
curl https://codeshare-realtime.onrender.com/health
```

The web response should show `"database":true` and `"aiConfigured":true`. The
realtime response should show `"ok":true` and a small `uptimeSeconds`. Open two
browser windows on the same room to confirm cursor/presence sync, then try an
AI action and a snapshot download.

## Troubleshooting

| Symptom                                           | Likely cause                                                          |
| ------------------------------------------------- | --------------------------------------------------------------------- |
| Realtime health takes ~1 minute                   | Render free instance was cold; the keep-warm job should prevent this  |
| Editor stays “Connecting”                         | Wrong `NEXT_PUBLIC_REALTIME_URL`, or Render origin allowlist mismatch |
| `403` on WebSocket upgrade                        | `REALTIME_ALLOWED_ORIGINS` does not include the exact Vercel origin   |
| `401` on WebSocket upgrade                        | `ROOM_TOKEN_SECRET` differs between Vercel and Render                 |
| AI returns `503`                                  | Missing `WATSONX_API_KEY` or `WATSONX_SPACE_ID` on Vercel             |
| AI returns `no_associated_service_instance_error` | Space has no Runtime instance attached                                |
| Snapshot download returns `503`                   | `COS_*` variables missing from Vercel runtime env                     |
| Magic-link email never arrives                    | Supabase redirect URL not set to the Vercel `/auth/callback`          |

## Why not Code Engine?

Code Engine cannot create a project on a trial IBM Cloud account; it requires a
paid/billable account. IBM Cloud Functions is not in the current always-free
catalog either, so it cannot replace the GitHub Actions jobs. The paid Code
Engine runbook is kept in [`code-engine.md`](code-engine.md) for cases where a
billable account is available.
