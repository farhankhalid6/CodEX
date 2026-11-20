import Link from "next/link";
import { CreateRoomForm } from "@/components/create-room-form";
import { SiteHeader } from "@/components/site-header";
import { IconEye, IconSparkles, IconUsers } from "@/components/icons";
import { displayNameFor, getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const features = [
  {
    icon: IconUsers,
    title: "Live, not polling",
    body: "Yjs CRDTs with Monaco. Coloured cursors, presence, and offline-tolerant edits.",
  },
  {
    icon: IconEye,
    body: "Every room gets a read-only link. Share a walkthrough without handing over the keyboard.",
    title: "A read-only link for every room",
  },
  {
    icon: IconSparkles,
    title: "Granite in the side panel",
    body: "Select code, then explain, review, or comment. Answers stream in; the document is never touched.",
  },
];

export default async function HomePage() {
  const user = await getCurrentUser();
  const username = await displayNameFor(user);

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-56 left-1/2 h-[560px] w-[880px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(10,132,255,0.22),transparent_65%)] blur-2xl" />
        <div className="absolute right-[-160px] bottom-[-220px] h-[480px] w-[480px] rounded-full bg-[radial-gradient(circle_at_center,rgba(48,209,88,0.14),transparent_65%)] blur-2xl" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" />
      </div>

      <SiteHeader username={username} />

      <main className="mx-auto grid w-full max-w-6xl items-start gap-12 px-5 pt-10 pb-20 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
        <section className="animate-fade-in">
          <span className="chip">
            <span className="size-1.5 rounded-full bg-accent" />
            IBM Cloud · Supabase · watsonx.ai
          </span>

          <h1 className="mt-5 text-4xl leading-[1.05] font-semibold tracking-[-0.03em] text-balance sm:text-5xl lg:text-[3.4rem]">
            Code together.
            <br />
            <span className="bg-[linear-gradient(100deg,var(--accent),#30d158)] bg-clip-text text-transparent">
              Understand it instantly.
            </span>
          </h1>

          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-muted sm:text-base">
            Open a link and you are in a shared editor with live cursors. Save a version before a
            risky refactor, fork a room into your own copy, and ask the AI explainer about any
            selection — without it ever editing your code.
          </p>

          <ul className="mt-8 space-y-4">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <li key={feature.title} className="flex gap-3.5">
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-panel text-accent">
                    <Icon width={17} height={17} />
                  </span>
                  <div>
                    <p className="text-sm font-medium">{feature.title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted">{feature.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
            <span>Monaco editor</span>
            <span aria-hidden>·</span>
            <span>Yjs + y-websocket</span>
            <span aria-hidden>·</span>
            <span>Postgres row-level security</span>
            <span aria-hidden>·</span>
            <span>IBM Code Engine</span>
          </div>

          {!user ? (
            <p className="mt-8 text-sm text-muted">
              Want saved snippets and version history?{" "}
              <Link href="/login" className="link font-medium">
                Sign in with email
              </Link>
              .
            </p>
          ) : null}
        </section>

        <section className="animate-fade-in lg:sticky lg:top-10">
          <CreateRoomForm signedIn={Boolean(user)} defaultName={username} />

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ["7 s", "autosave debounce"],
              ["2 h", "room token TTL"],
              ["1", "realtime instance"],
            ].map(([value, label]) => (
              <div key={label} className="rounded-xl border border-line bg-panel/60 px-2 py-3">
                <div className="font-mono text-sm font-semibold">{value}</div>
                <div className="mt-0.5 text-[10px] tracking-wide text-muted uppercase">{label}</div>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col gap-2 border-t border-line px-5 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <p>CodeShare · a student-scale realtime editor</p>
        <p>Anonymous rooms are deleted by the cleanup job after they expire.</p>
      </footer>
    </div>
  );
}
