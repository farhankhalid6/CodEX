"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import type { editor as MonacoEditor } from "monaco-editor";
import type { Awareness } from "y-protocols/awareness";
import {
  AWARENESS_USER_KEY,
  DEFAULT_LANGUAGE,
  FILE_EXTENSIONS,
  LANGUAGES,
  LANGUAGE_LABELS,
  MAX_CODE_CHARS,
  Y_META_KEY,
  Y_TEXT_KEY,
  colorForId,
  detectLanguage,
  guestName,
  isLanguage,
  slugify,
  type Language,
  type RoomRole,
} from "@codex/shared";
import { CodeEditor } from "@/components/editor/code-editor";
import {
  IconChat,
  IconCode,
  IconDownload,
  IconEye,
  IconFormat,
  IconPencil,
  IconShare,
  IconTerminal,
} from "@/components/icons";
import { Presence, type Peer } from "@/components/room/presence";
import { ThemeToggle } from "@/components/theme-toggle";
import { AiPanel } from "@/components/room/ai-panel";
import { ChatPanel } from "@/components/room/chat-panel";
import { ConsolePanel } from "@/components/room/console-panel";
import { ShareDialog } from "@/components/room/share-dialog";
import { VersionsPanel } from "@/components/room/versions-panel";
import { getClientId, getDisplayName, setDisplayName } from "@/lib/client-storage";
import { formatCode } from "@/lib/format-code";

type Editor = MonacoEditor.IStandaloneCodeEditor;
type ConnectionStatus = "connecting" | "connected" | "disconnected";
type SidePanel = "ai" | "chat" | "console" | "versions";

const AUTO_LANGUAGE_ORIGIN = "auto-language";
const INIT_LANGUAGE_ORIGIN = "init-language";
const MANUAL_LANGUAGE_ORIGIN = "manual-language";

interface Props {
  slug: string;
  initialTitle: string;
  initialLanguage: string;
  role: RoomRole;
  canEdit: boolean;
  displayName: string | null;
  expiresAt: string | null;
  viewKey: string | null;
  signedIn: boolean;
  shareToken: string | null;
}

interface AwarenessUser {
  name?: string;
  color?: string;
  colorLight?: string;
}

function realtimeBase(): string {
  const configured = process.env.NEXT_PUBLIC_REALTIME_URL;
  if (configured) return configured.replace(/\/+$/, "");

  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.hostname}:8080/ws`;
}

function readPeers(awareness: Awareness): Peer[] {
  const peers: Peer[] = [];

  awareness.getStates().forEach((state, clientId) => {
    const user = (state as Record<string, unknown>)[AWARENESS_USER_KEY] as
      AwarenessUser | undefined;

    if (!user || typeof user.name !== "string" || !user.name.trim()) return;

    peers.push({
      clientId,
      name: user.name,
      color: typeof user.color === "string" ? user.color : colorForId(String(clientId)),
      isSelf: clientId === awareness.clientID,
    });
  });

  peers.sort(
    (left, right) =>
      Number(right.isSelf) - Number(left.isSelf) || left.name.localeCompare(right.name),
  );

  return peers;
}

async function writeClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  area.remove();
}

function expiryLabel(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "Expired";
  if (days === 1) return "Expires tomorrow";
  return `Expires in ${days} days`;
}

export function RoomClient({
  slug,
  initialTitle,
  initialLanguage,
  role,
  canEdit,
  displayName,
  expiresAt,
  viewKey,
  signedIn,
  shareToken,
}: Props) {
  const initial = isLanguage(initialLanguage) ? initialLanguage : DEFAULT_LANGUAGE;

  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [synced, setSynced] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [title, setTitle] = useState(initialTitle);
  const [language, setLanguage] = useState<Language>(initial);
  const [chars, setChars] = useState(0);
  const [selection, setSelection] = useState("");
  const [panel, setPanel] = useState<SidePanel>("ai");
  const [userName, setUserName] = useState(displayName ?? "");
  const [shareOpen, setShareOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const clientIdRef = useRef("");
  const userColorRef = useRef("");
  const userNameRef = useRef(displayName ?? "");
  const languageLockedRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    document.title = `${title} · CodEX`;
  }, [title]);

  /*
   * Connection lifecycle. The Y.Doc is created inside this effect so React's
   * development-mode double mount (and an explicit retry) always starts from a
   * clean document.
   */
  useEffect(() => {
    let cancelled = false;
    let created: WebsocketProvider | null = null;
    let refreshTimer: ReturnType<typeof setInterval> | null = null;
    let removeVisibilityListener: (() => void) | null = null;
    let lastMintAt = 0;

    const ydoc = new Y.Doc();
    setDoc(ydoc);
    setProvider(null);
    setToken(null);
    setTokenError(null);
    setStatus("connecting");
    setSynced(false);
    setPeers([]);

    const clientId = clientIdRef.current || getClientId();
    clientIdRef.current = clientId;

    const color = colorForId(clientId);
    userColorRef.current = color;
    const name = (displayName || getDisplayName() || guestName(clientId)).trim().slice(0, 40);
    userNameRef.current = name;
    setUserName(name);

    const mint = async (): Promise<string> => {
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId,
          displayName: userNameRef.current,
          viewKey: viewKey ?? undefined,
          shareToken: shareToken ?? undefined,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };

      if (!response.ok || !data.token) {
        throw new Error(data.error ?? `Could not join the room (${response.status})`);
      }

      lastMintAt = Date.now();
      return data.token;
    };

    (async () => {
      try {
        const firstToken = await mint();
        if (cancelled) return;

        setToken(firstToken);

        const websocket = new WebsocketProvider(realtimeBase(), slug, ydoc, {
          connect: false,
          params: { token: firstToken },
        });

        created = websocket;
        setProvider(websocket);

        websocket.awareness.setLocalStateField(AWARENESS_USER_KEY, {
          name,
          color,
          colorLight: `${color}33`,
        });

        const onAwareness = () => {
          if (cancelled) return;
          setPeers(readPeers(websocket.awareness));
        };

        websocket.awareness.on("change", onAwareness);
        onAwareness();

        websocket.on("status", (event: { status: string }) => {
          if (cancelled) return;

          if (event.status === "connected") {
            setStatus("connected");
          } else if (event.status === "connecting") {
            setStatus("connecting");
            setSynced(false);
          } else {
            setStatus("disconnected");
            setSynced(false);
          }
        });

        websocket.on("sync", (isSynced: boolean) => {
          if (!cancelled) setSynced(isSynced);
        });

        websocket.connect();

        // Room tokens live for two hours. Refresh well before that; y-websocket
        // reads `params` for every new socket, so a reconnect picks up the new
        // token automatically.
        const refreshToken = async () => {
          try {
            const next = await mint();
            if (cancelled || !created) return;
            created.params = { ...created.params, token: next };
            setToken(next);
          } catch {
            // Keep the existing token; the next attempt or a reload will retry.
          }
        };

        refreshTimer = setInterval(() => void refreshToken(), 90 * 60 * 1000);

        // Background tabs may have their timers throttled past the token TTL.
        // Refresh shortly after the user returns if the last mint is getting old.
        const onVisible = () => {
          if (document.visibilityState === "visible" && Date.now() - lastMintAt > 60 * 60 * 1000) {
            void refreshToken();
          }
        };
        document.addEventListener("visibilitychange", onVisible);
        removeVisibilityListener = () =>
          document.removeEventListener("visibilitychange", onVisible);
      } catch (error) {
        if (cancelled) return;
        setTokenError(error instanceof Error ? error.message : "Could not connect to the room");
        setStatus("disconnected");
      }
    })();

    return () => {
      cancelled = true;
      if (refreshTimer) clearInterval(refreshTimer);
      removeVisibilityListener?.();
      if (created) {
        created.awareness.setLocalState(null);
        created.destroy();
      }
      ydoc.destroy();
    };
  }, [attempt, slug, displayName, viewKey, shareToken]);

  /* Language is shared through the room's Y.Map, not through the URL. */
  useEffect(() => {
    if (!doc) return;

    const meta = doc.getMap<unknown>(Y_META_KEY);

    const apply = (_event: Y.YMapEvent<unknown>, transaction: Y.Transaction) => {
      const value = meta.get("language");
      if (isLanguage(value)) setLanguage(value);

      // A deliberate local picker change wins over future auto-detection.
      if (transaction.origin === MANUAL_LANGUAGE_ORIGIN) {
        languageLockedRef.current = true;
      }
    };

    meta.observe(apply);

    const current = meta.get("language");
    if (isLanguage(current)) setLanguage(current);

    if (canEdit && !isLanguage(current)) {
      doc.transact(() => meta.set("language", initial), INIT_LANGUAGE_ORIGIN);
    }

    return () => meta.unobserve(apply);
  }, [doc, canEdit, initial]);

  /* Character count, size cap, and best-effort language detection on edits. */
  useEffect(() => {
    if (!doc) return;

    const text = doc.getText(Y_TEXT_KEY);
    const meta = doc.getMap<unknown>(Y_META_KEY);
    let capping = false;
    let initialRead = true;

    const update = () => {
      setChars(text.length);

      if (initialRead) {
        initialRead = false;
      } else if (canEdit && !languageLockedRef.current && text.length >= 12) {
        const detected = detectLanguage(text.toString());
        if (detected !== "plaintext" && detected !== meta.get("language")) {
          doc.transact(() => meta.set("language", detected), AUTO_LANGUAGE_ORIGIN);
        }
      }

      if (!canEdit || capping || text.length <= MAX_CODE_CHARS) return;

      capping = true;
      doc.transact(() => {
        text.delete(MAX_CODE_CHARS, text.length - MAX_CODE_CHARS);
      }, "cap");
      capping = false;
    };

    text.observe(update);
    update();

    return () => text.unobserve(update);
  }, [doc, canEdit]);

  /* Bind Monaco's model to the shared Y.Text once both are available. */
  useEffect(() => {
    if (!doc || !provider || !editor) return;

    const model = editor.getModel();
    if (!model) return;

    let disposed = false;
    let binding: { destroy(): void } | null = null;

    // y-monaco touches Monaco/window at module evaluation, so keep it out of SSR.
    void import("y-monaco")
      .then(({ MonacoBinding }) => {
        if (disposed) return;
        binding = new MonacoBinding(
          doc.getText(Y_TEXT_KEY),
          model,
          new Set([editor]),
          provider.awareness,
        );
      })
      .catch((error) => {
        if (!disposed) console.error("Failed to bind the editor", error);
      });

    return () => {
      disposed = true;
      binding?.destroy();
    };
  }, [doc, provider, editor]);

  const onReady = useCallback((next: Editor) => setEditor(next), []);
  const onSelectionChange = useCallback((text: string) => setSelection(text), []);

  const selectAll = useCallback(() => {
    const model = editor?.getModel();
    if (!editor || !model) return;
    editor.setSelection(model.getFullModelRange());
    editor.focus();
  }, [editor]);

  const getCode = useCallback(() => doc?.getText(Y_TEXT_KEY).toString() ?? "", [doc]);

  const changeLanguage = (value: string) => {
    if (!isLanguage(value)) return;
    languageLockedRef.current = true;
    setLanguage(value);
    if (!doc || !canEdit) return;
    doc.transact(
      () => doc.getMap<unknown>(Y_META_KEY).set("language", value),
      MANUAL_LANGUAGE_ORIGIN,
    );
  };

  async function renameRoom() {
    if (role !== "owner") return;

    const next = window.prompt("Room title", title)?.trim();
    if (!next || next === title) return;

    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: next }),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not rename the room");

      setTitle(next);
      showToast("Room renamed");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not rename the room");
    }
  }

  function renameSelf() {
    const next = window.prompt("Your display name", userName)?.trim();
    if (!next) return;

    const name = next.slice(0, 40);
    userNameRef.current = name;
    setUserName(name);
    setDisplayName(name);

    const awareness = provider?.awareness;
    if (awareness) {
      const color = userColorRef.current || colorForId(clientIdRef.current);
      awareness.setLocalStateField(AWARENESS_USER_KEY, {
        name,
        color,
        colorLight: `${color}33`,
      });
    }
  }

  async function copy(text: string, message: string) {
    try {
      await writeClipboard(text);
      showToast(message);
    } catch {
      showToast("Could not copy to the clipboard");
    }
  }

  function formatDocument() {
    if (!doc || !canEdit) return;

    const text = doc.getText(Y_TEXT_KEY);
    const formatted = formatCode(text.toString(), language);
    if (formatted === text.toString()) {
      showToast("Already formatted");
      return;
    }

    doc.transact(() => {
      text.delete(0, text.length);
      text.insert(0, formatted);
    }, "format");

    showToast("Code formatted");
  }

  function download() {
    if (!doc) return;

    const text = doc.getText(Y_TEXT_KEY).toString();
    const extension = FILE_EXTENSIONS[language] ?? "txt";
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `${slugify(title)}.${extension}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function restore(contentText: string) {
    if (!doc || !canEdit) return;

    const text = doc.getText(Y_TEXT_KEY);
    doc.transact(() => {
      text.delete(0, text.length);
      text.insert(0, contentText);
    }, "restore");

    showToast("Version restored");
  }

  const expiry = expiryLabel(expiresAt);

  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line px-2.5 py-2 sm:gap-3 sm:px-4">
        <Link href="/" className="icon-btn" title="CodEX home" aria-label="CodEX home">
          <IconCode width={17} height={17} />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-sm font-semibold tracking-tight">{title}</h1>

            {role === "owner" ? (
              <button
                type="button"
                onClick={() => void renameRoom()}
                className="icon-btn size-7 shrink-0"
                title="Rename room"
                aria-label="Rename room"
              >
                <IconPencil width={13} height={13} />
              </button>
            ) : null}

            {!canEdit ? (
              <span className="chip shrink-0 border-warning/30 text-warning">
                <IconEye width={11} height={11} />
                Read-only
              </span>
            ) : null}
          </div>

          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
            <StatusPill status={status} synced={synced} error={tokenError} />
            <span aria-hidden>·</span>
            <span className="truncate">{LANGUAGE_LABELS[language]}</span>
            <span className="hidden sm:inline" aria-hidden>
              ·
            </span>
            <span className="hidden sm:inline">{chars.toLocaleString()} chars</span>
            {expiry ? (
              <>
                <span className="hidden md:inline" aria-hidden>
                  ·
                </span>
                <span className="hidden md:inline">{expiry}</span>
              </>
            ) : null}
          </div>
        </div>

        <select
          className="input hidden h-9 w-auto py-1.5 text-xs md:block"
          value={language}
          onChange={(event) => changeLanguage(event.target.value)}
          disabled={!canEdit}
          aria-label="Language"
          title={canEdit ? "Language (shared with everyone)" : "Language is set by the editor"}
        >
          {LANGUAGES.map((value) => (
            <option key={value} value={value}>
              {LANGUAGE_LABELS[value]}
            </option>
          ))}
        </select>

        <Presence peers={peers} onRenameSelf={renameSelf} />

        {canEdit ? (
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="btn btn-ghost h-9 gap-1.5 px-2.5"
            title="Share this room"
          >
            <IconShare width={15} height={15} />
            <span className="hidden lg:inline">Share</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={download}
          className="icon-btn hidden sm:inline-flex"
          title="Download the code"
          aria-label="Download the code"
        >
          <IconDownload width={16} height={16} />
        </button>

        <span className="hidden sm:inline-flex">
          <ThemeToggle />
        </span>
      </header>

      {tokenError ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-danger/30 bg-danger/10 px-4 py-2 text-sm text-danger">
          <span>{tokenError}</span>
          <button
            type="button"
            className="btn btn-ghost h-8 border-danger/30 px-2.5 text-danger"
            onClick={() => setAttempt((value) => value + 1)}
          >
            Retry connection
          </button>
        </div>
      ) : null}

      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,42dvh)] lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-1">
        <section className="relative min-h-0 border-b border-line lg:border-r lg:border-b-0">
          <CodeEditor
            language={language}
            readOnly={!canEdit}
            onReady={onReady}
            onSelectionChange={onSelectionChange}
          />

          {canEdit ? (
            <button
              type="button"
              onClick={formatDocument}
              className="btn btn-soft absolute top-3 right-4 z-10 h-8 gap-1.5 px-2.5 text-xs shadow-lg"
              title={`Pretty print ${LANGUAGE_LABELS[language]} code`}
            >
              <IconFormat width={14} height={14} />
              Format
            </button>
          ) : null}

          {!canEdit ? (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel/95 px-3 py-1.5 text-[11px] text-muted shadow-lg backdrop-blur">
              Read-only view — changes are disabled
            </div>
          ) : null}
        </section>

        <aside className="flex min-h-0 flex-col bg-elevated">
          <div className="flex shrink-0 gap-1 border-b border-line p-2">
            <button
              type="button"
              className="btn btn-ghost flex-1 gap-1.5 px-2 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
              data-active={panel === "ai"}
              onClick={() => setPanel("ai")}
            >
              AI
            </button>
            <button
              type="button"
              className="btn btn-ghost flex-1 gap-1.5 px-2 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
              data-active={panel === "chat"}
              onClick={() => setPanel("chat")}
            >
              <IconChat width={14} height={14} />
              Chat
            </button>
            <button
              type="button"
              className="btn btn-ghost flex-1 gap-1.5 px-2 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
              data-active={panel === "console"}
              onClick={() => setPanel("console")}
            >
              <IconTerminal width={14} height={14} />
              Run
            </button>
            <button
              type="button"
              className="btn btn-ghost flex-1 gap-1.5 px-2 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
              data-active={panel === "versions"}
              onClick={() => setPanel("versions")}
            >
              Versions
            </button>
          </div>

          <div className={`min-h-0 flex-1 ${panel === "chat" ? "p-3" : "overflow-y-auto p-3"}`}>
            {panel === "ai" ? (
              <AiPanel
                roomSlug={slug}
                language={language}
                selection={selection}
                token={token}
                onSelectAll={selectAll}
              />
            ) : panel === "chat" ? (
              <ChatPanel
                slug={slug}
                provider={provider}
                status={status}
                signedIn={signedIn}
                name={userName}
              />
            ) : panel === "console" ? (
              <ConsolePanel
                roomSlug={slug}
                language={language}
                selection={selection}
                token={token}
                getCode={getCode}
              />
            ) : (
              <VersionsPanel
                roomSlug={slug}
                token={token}
                canEdit={canEdit}
                doc={doc}
                onRestore={restore}
              />
            )}
          </div>
        </aside>
      </main>

      <div className="sr-only" aria-live="polite">
        {toast ?? ""}
      </div>

      {toast ? (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-line bg-panel px-4 py-2 text-sm shadow-2xl">
          {toast}
        </div>
      ) : null}

      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={slug}
        token={token}
        onCopied={showToast}
      />
    </div>
  );
}

function StatusPill({
  status,
  synced,
  error,
}: {
  status: ConnectionStatus;
  synced: boolean;
  error: string | null;
}) {
  if (error) {
    return (
      <span className="inline-flex items-center gap-1 text-danger">
        <span className="size-1.5 rounded-full bg-danger" />
        Offline
      </span>
    );
  }

  if (status === "connected") {
    return (
      <span className="inline-flex items-center gap-1 text-success">
        <span className="size-1.5 rounded-full bg-success" />
        {synced ? "Live" : "Syncing"}
      </span>
    );
  }

  if (status === "connecting") {
    return (
      <span className="inline-flex items-center gap-1 text-accent">
        <span className="size-1.5 animate-pulse rounded-full bg-accent" />
        Connecting
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-warning">
      <span className="size-1.5 rounded-full bg-warning" />
      Reconnecting
    </span>
  );
}
