# CodEX home page — generator prompt

Copy the block below into any AI UI builder (v0, Lovable, Bolt, ChatGPT, Claude, etc.).

```text
Create a polished landing page for "CodEX", a free realtime collaborative code editor with an AI explainer.

Style: dark, developer-first, modern SaaS. Deep navy/near-black background, subtle grid/glow, cyan + violet accents, Inter-like typography, generous whitespace, rounded cards, tasteful micro-interactions, responsive mobile-first. No stock-photo people; use a stylized code-editor mock UI instead.

Tone: confident but honest — "student-scale", free tier, no credit card.

Sections:
1. Sticky header: CodEX logo mark, links (Features, How it works, AI), "Sign in" and primary "Open a room" CTA.
2. Hero: headline "Code together. Understand everything." Subtitle: "A Monaco editor that syncs instantly with Yjs, coloured cursors, read-only links, saved versions, and a watsonx.ai side panel that explains, finds bugs and suggests comments — without ever touching your code." CTA buttons: "Create a room" and "See how it works".
3. Product mock: a dark editor panel with two coloured cursors, a presence row, and a right-hand AI panel showing a streamed explanation with three tabs: Explain / Find bugs / Add comments.
4. Feature grid (6 cards): Realtime Yjs sync; Coloured cursors & presence; Read-only links & expiring anonymous rooms; Snapshots, restore & JSON download; AI explainer with per-user/IP limits; Free stack — Vercel, Render, Supabase, IBM watsonx.ai & COS.
5. "How it works" 3 steps: Open a link → Edit together → Ask AI about any selection.
6. Safety strip: "AI output never auto-applies. Selected code is treated as untrusted. Rooms are scoped by signed tokens. RLS protects private data."
7. Stats row: "7 s autosave · 2 h room token · 1 realtime instance · $0/month to run".
8. Footer: CodEX · built on IBM Cloud · links to GitHub, docs and health status.

Constraints:
- Use the name "CodEX" everywhere. Do not invent other product names.
- Buttons should link to: https://codeshare-web-kappa.vercel.app (app), /login, /docs, /api/health.
- Keep copy factual; do not claim paid features or custom domains.
- Output a single responsive page with accessible semantics, keyboard-focus states and no external image dependencies.
```
