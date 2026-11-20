"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DEFAULT_LANGUAGE,
  DEFAULT_ROOM_TITLE,
  LANGUAGES,
  LANGUAGE_LABELS,
  type Language,
} from "@codeshare/shared";
import { IconArrowRight, IconLink } from "@/components/icons";
import { getDisplayName, setDisplayName } from "@/lib/client-storage";

interface Props {
  signedIn: boolean;
  defaultName?: string | null;
}

type ExpiryOption = "1" | "7" | "30" | "never";

export function CreateRoomForm({ signedIn, defaultName }: Props) {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState<Language>(DEFAULT_LANGUAGE);
  const [visibility, setVisibility] = useState<"public-link" | "private">("public-link");
  const [expiry, setExpiry] = useState<ExpiryOption>("7");
  const [name, setName] = useState(defaultName ?? "");
  const [joinValue, setJoinValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createRoom(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    const displayName = (name || getDisplayName()).trim();
    if (displayName) setDisplayName(displayName);

    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || DEFAULT_ROOM_TITLE,
          language,
          visibility: signedIn ? visibility : "public-link",
          expiresInDays: expiry === "never" ? null : Number(expiry),
          displayName: displayName || undefined,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error ?? `Could not create the room (${response.status})`);
      }

      router.push(`/r/${data.slug}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong");
      setBusy(false);
    }
  }

  function joinRoom(event: FormEvent) {
    event.preventDefault();
    const raw = joinValue.trim();
    if (!raw) return;

    let slug = raw;
    try {
      const url = new URL(raw);
      slug = url.pathname.split("/").filter(Boolean).pop() ?? raw;
    } catch {
      // not a URL; treat as a room code
    }

    router.push(`/r/${encodeURIComponent(slug)}`);
  }

  return (
    <div className="card p-5 shadow-2xl shadow-black/20 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Start a room</h2>
          <p className="mt-1 text-sm text-muted">
            {signedIn
              ? "Saved to your account, with snapshots and a dashboard."
              : "No account needed. Anonymous rooms expire automatically."}
          </p>
        </div>
        <span className="chip shrink-0">
          <span className="size-1.5 rounded-full bg-success" />
          live
        </span>
      </div>

      <form className="mt-5 space-y-4" onSubmit={createRoom}>
        <div className="field">
          <label htmlFor="room-title">Title</label>
          <input
            id="room-title"
            className="input"
            placeholder="e.g. Two-pointer review"
            value={title}
            maxLength={120}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="field">
            <label htmlFor="room-language">Language</label>
            <select
              id="room-language"
              className="input"
              value={language}
              onChange={(event) => setLanguage(event.target.value as Language)}
            >
              {LANGUAGES.map((value) => (
                <option key={value} value={value}>
                  {LANGUAGE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="room-expiry">Expires</label>
            <select
              id="room-expiry"
              className="input"
              value={expiry}
              onChange={(event) => setExpiry(event.target.value as ExpiryOption)}
            >
              <option value="1">In 1 day</option>
              <option value="7">In 7 days</option>
              <option value="30">In 30 days</option>
              {signedIn ? <option value="never">Never</option> : null}
            </select>
          </div>
        </div>

        {signedIn ? (
          <div className="field">
            <label htmlFor="room-visibility">Who can edit</label>
            <select
              id="room-visibility"
              className="input"
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as "public-link" | "private")}
            >
              <option value="public-link">Anyone with the link</option>
              <option value="private">Only me (share a read-only link)</option>
            </select>
          </div>
        ) : null}

        {!signedIn ? (
          <div className="field">
            <label htmlFor="room-name">Your name (optional)</label>
            <input
              id="room-name"
              className="input"
              placeholder="Shown on your cursor"
              value={name}
              maxLength={40}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}

        <button type="submit" className="btn btn-primary w-full py-2.5" disabled={busy}>
          {busy ? "Creating room…" : "Create room"}
          {busy ? null : <IconArrowRight width={16} height={16} />}
        </button>
      </form>

      <div className="my-5 h-px bg-line" />

      <form className="flex gap-2" onSubmit={joinRoom}>
        <div className="relative flex-1">
          <IconLink
            width={15}
            height={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            className="input pl-9"
            placeholder="Paste a room link or code"
            value={joinValue}
            onChange={(event) => setJoinValue(event.target.value)}
            aria-label="Room link or code"
          />
        </div>
        <button type="submit" className="btn btn-soft shrink-0">
          Join
        </button>
      </form>
    </div>
  );
}
