"use client";

import { useCallback, useEffect, useState } from "react";
import * as Y from "yjs";
import { Y_TEXT_KEY } from "@codex/shared";
import { IconHistory, IconPlus } from "@/components/icons";
import { withBasePath } from "@/lib/base-path";
import { bytesToBase64 } from "@/lib/base64";

interface Props {
  roomSlug: string;
  token: string | null;
  canEdit: boolean;
  doc: Y.Doc | null;
  onRestore: (contentText: string) => void;
}

interface SnapshotSummary {
  id: string;
  label: string | null;
  createdAt: string;
  chars: number;
}

interface SnapshotDetail {
  id: string;
  label: string | null;
  contentText: string;
  stateBase64: string;
  createdAt: string;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function VersionsPanel({ roomSlug, token, canEdit, doc, onRestore }: Props) {
  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(
        withBasePath(`/api/rooms/${encodeURIComponent(roomSlug)}/snapshots`),
        {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );

      const data = (await response.json().catch(() => ({}))) as {
        snapshots?: SnapshotSummary[];
        error?: string;
      };

      if (!response.ok) throw new Error(data.error ?? "Could not load versions");

      setSnapshots(data.snapshots ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load versions");
    } finally {
      setLoading(false);
    }
  }, [roomSlug, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!token || !doc || !canEdit || saving) return;

    const label = window.prompt("Label this version (optional)", "");
    if (label === null) return;

    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const text = doc.getText(Y_TEXT_KEY);
      const response = await fetch(
        withBasePath(`/api/rooms/${encodeURIComponent(roomSlug)}/snapshots`),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            label: label.trim() || undefined,
            contentText: text.toString(),
            stateBase64: bytesToBase64(Y.encodeStateAsUpdate(doc)),
          }),
        },
      );

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save the version");

      setNotice("Version saved");
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save the version");
    } finally {
      setSaving(false);
    }
  }

  async function restore(snapshot: SnapshotSummary) {
    if (!token || !canEdit || restoringId) return;

    const confirmed = window.confirm(
      `Replace the current document with "${snapshot.label ?? "this version"}"? Everyone in the room will see the change, and it can be undone with Ctrl/Cmd+Z.`,
    );
    if (!confirmed) return;

    setRestoringId(snapshot.id);
    setError(null);
    setNotice(null);

    try {
      const response = await fetch(
        withBasePath(`/api/rooms/${encodeURIComponent(roomSlug)}/snapshots/${snapshot.id}`),
        {
          headers: { authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );

      const data = (await response.json().catch(() => ({}))) as {
        snapshot?: SnapshotDetail;
        error?: string;
      };

      if (!response.ok || !data.snapshot) {
        throw new Error(data.error ?? "Could not load that version");
      }

      onRestore(data.snapshot.contentText);
      setNotice("Version restored");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not restore that version");
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <IconHistory width={15} height={15} className="text-accent" />
            Versions
          </h2>
          <p className="mt-0.5 text-[11px] text-muted">
            {snapshots.length > 0
              ? `${snapshots.length} saved`
              : "Save a checkpoint before a risky change"}
          </p>
        </div>

        {canEdit ? (
          <button
            type="button"
            className="btn btn-primary h-8 gap-1 px-2.5 text-xs"
            onClick={() => void save()}
            disabled={!token || !doc || saving}
          >
            <IconPlus width={13} height={13} />
            {saving ? "Saving…" : "Save"}
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-danger">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-xs text-success">
          {notice}
        </div>
      ) : null}

      {!canEdit ? (
        <p className="rounded-lg border border-line bg-panel px-3 py-2 text-[11px] leading-relaxed text-muted">
          This is a read-only link. You can browse versions, but only editors can save or restore
          them.
        </p>
      ) : null}

      {loading && snapshots.length === 0 ? (
        <div className="space-y-2">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-16 animate-pulse rounded-xl border border-line bg-panel"
            />
          ))}
        </div>
      ) : null}

      {!loading && snapshots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center">
          <p className="text-sm font-medium">No versions yet</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Versions capture the whole Yjs document, so restoring one replaces the shared code for
            everyone.
          </p>
        </div>
      ) : null}

      <div className="space-y-2">
        {snapshots.map((snapshot) => (
          <div key={snapshot.id} className="rounded-xl border border-line bg-panel px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium">
                  {snapshot.label?.trim() || "Untitled version"}
                </p>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {formatDate(snapshot.createdAt)} · {snapshot.chars.toLocaleString()} chars
                </p>
              </div>

              <button
                type="button"
                className="btn btn-ghost h-7 shrink-0 px-2 text-[11px]"
                onClick={() => void restore(snapshot)}
                disabled={!canEdit || !token || restoringId !== null}
                title={canEdit ? "Restore this version" : "Read-only link"}
              >
                {restoringId === snapshot.id ? "Restoring…" : "Restore"}
              </button>
            </div>
          </div>
        ))}
      </div>

      {token ? (
        <button
          type="button"
          className="btn btn-ghost mt-1 text-xs"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "Refresh list"}
        </button>
      ) : null}

      <p className="mt-auto border-t border-line pt-3 text-[10.5px] leading-relaxed text-muted">
        Restoring replaces the live document content for every participant. The room keeps the
        newest 50 versions automatically.
      </p>
    </div>
  );
}
