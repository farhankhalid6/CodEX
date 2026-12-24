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
  GIT_BRANCH_MAIN,
  GIT_REVIEW_MAX_CHARS,
  LANGUAGES,
  LANGUAGE_LABELS,
  MAX_CODE_CHARS,
  Y_GIT_KEY,
  Y_META_KEY,
  Y_TEXT_KEY,
  canMergePr,
  cherryPickCommit,
  colorForId,
  createEmptyGitState,
  detectLanguage,
  guestName,
  hashCode,
  isGitState,
  isLanguage,
  makeCommitId,
  makeNotificationId,
  makePrId,
  normalizeBranchName,
  prBaseChanged,
  prMergePreview,
  rebasePrOntoCode,
  refreshPrBase,
  slugify,
  updatePrHead,
  withBranch,
  withBranchDeleted,
  withCommit,
  withNotification,
  withPullRequest,
  type GitCommit,
  type GitNotification,
  type GitPullRequest,
  type GitState,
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
  IconHistory,
  IconPencil,
  IconShare,
  IconTerminal,
} from "@/components/icons";
import { Presence, type Peer } from "@/components/room/presence";
import { ThemeToggle } from "@/components/theme-toggle";
import { AiPanel } from "@/components/room/ai-panel";
import { ChatPanel } from "@/components/room/chat-panel";
import { ConsolePanel } from "@/components/room/console-panel";
import { GitPanel } from "@/components/room/git-panel";
import { ShareDialog } from "@/components/room/share-dialog";
import { VersionsPanel } from "@/components/room/versions-panel";
import { withBasePath } from "@/lib/base-path";
import { getClientId, getDisplayName, setDisplayName } from "@/lib/client-storage";
import { loadDraftDoc, saveDraftDoc } from "@/lib/draft-doc";
import { formatCode } from "@/lib/format-code";

type Editor = MonacoEditor.IStandaloneCodeEditor;
type ConnectionStatus = "connecting" | "connected" | "disconnected";
type EditorMode = "shared" | "draft";
type SidePanel = "ai" | "chat" | "console" | "versions" | "git";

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

interface PendingCommit {
  commit: GitCommit;
  code: string;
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

function readGitState(doc: Y.Doc): GitState {
  const raw = doc.getMap<unknown>(Y_GIT_KEY).get("state");
  return isGitState(raw) ? raw : createEmptyGitState();
}

function writeGitState(doc: Y.Doc, state: GitState, origin: string): void {
  doc.transact(() => doc.getMap<unknown>(Y_GIT_KEY).set("state", state), origin);
}

function replaceText(text: Y.Text, value: string, origin: string): void {
  text.doc?.transact(() => {
    text.delete(0, text.length);
    text.insert(0, value);
  }, origin);
}

function gitNotice(
  actorId: string,
  actorName: string,
  kind: GitNotification["kind"],
  message: string,
): GitNotification {
  const at = new Date().toISOString();
  return {
    id: makeNotificationId(`${actorId}:${at}:${Math.random()}`),
    at,
    actorId,
    actorName,
    kind,
    message,
  };
}

function hasConflictMarkers(code: string): boolean {
  return /^(<<<<<<<|=======|>>>>>>>)/m.test(code);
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
  const [mode, setMode] = useState<EditorMode>(canEdit ? "draft" : "shared");
  const [draft, setDraft] = useState<{ doc: Y.Doc; text: Y.Text } | null>(null);
  const [draftCode, setDraftCode] = useState("");
  const [sharedCode, setSharedCode] = useState("");
  const [gitState, setGitState] = useState<GitState>(() => createEmptyGitState());
  const [currentBranch, setCurrentBranch] = useState(GIT_BRANCH_MAIN);
  const [pendingCommits, setPendingCommits] = useState<Record<string, PendingCommit>>({});
  const [gitBusy, setGitBusy] = useState<string | null>(null);
  const [gitError, setGitError] = useState<string | null>(null);

  const clientIdRef = useRef("");
  const userColorRef = useRef("");
  const userNameRef = useRef(displayName ?? "");
  const languageLockedRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftSeededRef = useRef(false);
  const seenNotificationsRef = useRef<Set<string>>(new Set());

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
      const response = await fetch(withBasePath(`/api/rooms/${encodeURIComponent(slug)}/token`), {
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

        const refreshToken = async () => {
          try {
            const next = await mint();
            if (cancelled || !created) return;
            created.params = { ...created.params, token: next };
            setToken(next);
          } catch {}
        };

        refreshTimer = setInterval(() => void refreshToken(), 90 * 60 * 1000);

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

  useEffect(() => {
    if (!canEdit) {
      setDraft(null);
      setDraftCode("");
      setMode("shared");
      return;
    }

    const clientId = clientIdRef.current || getClientId();
    if (!clientId) return;

    clientIdRef.current = clientId;
    draftSeededRef.current = false;
    const loaded = loadDraftDoc(slug, clientId);
    setDraft(loaded);
    setDraftCode(loaded.text.toString());
    setMode("draft");

    return () => {
      saveDraftDoc(slug, clientId, loaded.doc);
      loaded.doc.destroy();
    };
  }, [slug, canEdit]);

  useEffect(() => {
    if (!doc) return;

    const meta = doc.getMap<unknown>(Y_META_KEY);

    const apply = (_event: Y.YMapEvent<unknown>, transaction: Y.Transaction) => {
      const value = meta.get("language");
      if (isLanguage(value)) setLanguage(value);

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

  useEffect(() => {
    if (!doc) return;

    const text = doc.getText(Y_TEXT_KEY);
    const meta = doc.getMap<unknown>(Y_META_KEY);
    let capping = false;
    let initialRead = true;

    const update = () => {
      const shared = text.toString();
      setChars(text.length);
      setSharedCode(shared);

      if (draft && canEdit && !draftSeededRef.current && shared.length > 0) {
        if (draft.text.length === 0) {
          draft.doc.transact(() => draft.text.insert(0, shared), "draft-seed");
          saveDraftDoc(slug, clientIdRef.current, draft.doc);
        }
        draftSeededRef.current = true;
      }

      if (initialRead) {
        initialRead = false;
      } else if (canEdit && !languageLockedRef.current && text.length >= 12) {
        const detected = detectLanguage(shared);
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
  }, [doc, canEdit, draft, slug]);

  useEffect(() => {
    if (!draft || !canEdit) return;

    let capping = false;

    const update = () => {
      setDraftCode(draft.text.toString());

      if (!capping && draft.text.length > MAX_CODE_CHARS) {
        capping = true;
        draft.doc.transact(() => {
          draft.text.delete(MAX_CODE_CHARS, draft.text.length - MAX_CODE_CHARS);
        }, "draft-cap");
        capping = false;
      }

      saveDraftDoc(slug, clientIdRef.current, draft.doc);
    };

    draft.text.observe(update);
    update();

    return () => {
      draft.text.unobserve(update);
      saveDraftDoc(slug, clientIdRef.current, draft.doc);
    };
  }, [draft, canEdit, slug]);

  useEffect(() => {
    if (!doc) return;

    const gitMap = doc.getMap<unknown>(Y_GIT_KEY);
    let firstRead = true;

    const apply = () => {
      const raw = gitMap.get("state");
      const next = isGitState(raw) ? raw : createEmptyGitState();
      setGitState(next);

      const seen = seenNotificationsRef.current;
      if (firstRead) {
        for (const notification of next.notifications) seen.add(notification.id);
        firstRead = false;
        return;
      }

      for (const notification of next.notifications) {
        if (seen.has(notification.id)) continue;
        seen.add(notification.id);
        if (notification.actorId !== clientIdRef.current) showToast(notification.message);
      }
    };

    const raw = gitMap.get("state");
    if (!isGitState(raw) && canEdit) writeGitState(doc, createEmptyGitState(), "git-init");

    gitMap.observe(apply);
    apply();

    return () => gitMap.unobserve(apply);
  }, [doc, canEdit, showToast]);

  useEffect(() => {
    if (!doc || !editor) return;

    const model = editor.getModel();
    if (!model) return;

    let disposed = false;
    let binding: { destroy(): void } | null = null;

    const ytext = mode === "draft" && draft ? draft.text : doc.getText(Y_TEXT_KEY);
    const editors = new Set<Editor>(mode === "shared" ? [editor] : []);
    const awareness = mode === "shared" ? (provider?.awareness ?? null) : null;

    if (mode === "draft" && provider) {
      provider.awareness.setLocalStateField("selection", null);
    }

    void import("y-monaco")
      .then(({ MonacoBinding }) => {
        if (disposed) return;
        binding = new MonacoBinding(ytext, model, editors, awareness);
      })
      .catch((error) => {
        if (!disposed) console.error("Failed to bind the editor", error);
      });

    return () => {
      disposed = true;
      binding?.destroy();
    };
  }, [doc, provider, editor, mode, draft]);

  const onReady = useCallback((next: Editor) => setEditor(next), []);
  const onSelectionChange = useCallback((text: string) => setSelection(text), []);

  const selectAll = useCallback(() => {
    const model = editor?.getModel();
    if (!editor || !model) return;
    editor.setSelection(model.getFullModelRange());
    editor.focus();
  }, [editor]);

  const getCode = useCallback(() => {
    if (mode === "draft" && draft) return draft.text.toString();
    return doc?.getText(Y_TEXT_KEY).toString() ?? "";
  }, [doc, draft, mode]);

  const activeText = useCallback((): Y.Text | null => {
    if (mode === "draft" && draft) return draft.text;
    return doc?.getText(Y_TEXT_KEY) ?? null;
  }, [doc, draft, mode]);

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
      const response = await fetch(withBasePath(`/api/rooms/${encodeURIComponent(slug)}`), {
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
    if (!canEdit) return;

    const text = activeText();
    if (!text) return;

    const formatted = formatCode(text.toString(), language);
    if (formatted === text.toString()) {
      showToast("Already formatted");
      return;
    }

    text.doc?.transact(() => {
      text.delete(0, text.length);
      text.insert(0, formatted);
    }, "format");

    showToast("Code formatted");
  }

  function download() {
    const text = activeText()?.toString() ?? "";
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

  const changeMode = useCallback(
    (next: EditorMode) => {
      if (next === "draft" && !canEdit) return;
      setMode(next);
      setGitError(null);
    },
    [canEdit],
  );

  const pullDraft = useCallback(() => {
    if (!doc || !draft || !canEdit || mode !== "draft") return;

    const shared = doc.getText(Y_TEXT_KEY).toString();
    draft.doc.transact(() => {
      draft.text.delete(0, draft.text.length);
      if (shared) draft.text.insert(0, shared);
    }, "git-pull");
    saveDraftDoc(slug, clientIdRef.current, draft.doc);
    setGitError(null);
    showToast("Pulled shared code into draft");
  }, [canEdit, doc, draft, mode, showToast, slug]);

  const commitDraft = useCallback(
    (message: string) => {
      if (!doc || !draft || !canEdit || mode !== "draft") {
        setGitError("Switch to draft mode to commit.");
        return;
      }

      const trimmed = message.trim();
      if (!trimmed) {
        setGitError("Enter a commit message.");
        return;
      }

      const code = draft.text.toString();
      if (!code.trim()) {
        setGitError("There is nothing in the draft to commit.");
        return;
      }

      const branchName = normalizeBranchName(currentBranch);
      const state = readGitState(doc);
      const parentId =
        pendingCommits[branchName]?.commit.id ?? state.branches[branchName]?.headCommitId ?? null;
      const at = new Date().toISOString();
      const actorName = userNameRef.current || "Guest";
      const commit: GitCommit = {
        id: makeCommitId(`${clientIdRef.current}:${at}:${Math.random()}`),
        message: trimmed,
        author: actorName,
        codeHash: hashCode(code),
        packages: [],
        createdAt: at,
        parentId,
        branch: branchName,
      };

      let next = withCommit(state, commit);
      next = withNotification(
        next,
        gitNotice(
          clientIdRef.current,
          actorName,
          "commit",
          `Committed locally on ${branchName}: ${trimmed}`,
        ),
      );
      writeGitState(doc, next, "git-commit");
      setPendingCommits((current) => ({ ...current, [branchName]: { commit, code } }));
      setCurrentBranch(branchName);
      setGitError(null);
      showToast("Commit created in your draft");
    },
    [canEdit, currentBranch, doc, draft, mode, pendingCommits, showToast],
  );

  const pushBranch = useCallback(() => {
    if (!doc || !canEdit) return;

    const branchName = normalizeBranchName(currentBranch);
    const pending = pendingCommits[branchName];
    if (!pending) {
      setGitError("Commit to this branch before pushing.");
      return;
    }

    const state = readGitState(doc);
    const published: GitCommit = { ...pending.commit, branch: branchName, code: pending.code };
    let next = withCommit(state, published);
    next = withBranch(next, {
      name: branchName,
      headCommitId: published.id,
      updatedAt: new Date().toISOString(),
    });

    for (const pr of next.pullRequests) {
      if (pr.status === "open" && pr.sourceBranch === branchName) {
        next = withPullRequest(next, updatePrHead(pr, published.id));
      }
    }

    next = withNotification(
      next,
      gitNotice(
        clientIdRef.current,
        userNameRef.current || "Guest",
        "push",
        `Pushed ${branchName}: ${pending.commit.message}`,
      ),
    );
    writeGitState(doc, next, "git-push");

    if (branchName === GIT_BRANCH_MAIN) {
      replaceText(doc.getText(Y_TEXT_KEY), pending.code, "git-push-main");
    }

    setPendingCommits((current) => {
      const updated = { ...current };
      delete updated[branchName];
      return updated;
    });
    setGitError(null);
    showToast(`Pushed ${branchName}`);
  }, [canEdit, currentBranch, doc, pendingCommits, showToast]);

  const openPr = useCallback(
    (rawTitle: string) => {
      if (!doc || !canEdit) return;

      const branchName = normalizeBranchName(currentBranch);
      if (branchName === GIT_BRANCH_MAIN) {
        setGitError("Switch to a feature branch before opening a PR.");
        return;
      }

      const title = rawTitle.trim();
      if (!title) {
        setGitError("Enter a PR title.");
        return;
      }

      const state = readGitState(doc);
      const branchState = state.branches[branchName];
      if (!branchState?.headCommitId) {
        setGitError("Push the branch before opening a PR.");
        return;
      }

      const head = state.commits.find((commit) => commit.id === branchState.headCommitId);
      if (!head?.code) {
        setGitError("The pushed commit has no published code.");
        return;
      }

      const baseCode = doc.getText(Y_TEXT_KEY).toString();
      const pr: GitPullRequest = {
        id: makePrId(`${clientIdRef.current}:${branchName}:${head.id}:${Date.now()}`),
        title,
        author: userNameRef.current || "Guest",
        sourceBranch: branchName,
        sourceCommitId: head.id,
        baseBranch: GIT_BRANCH_MAIN,
        baseHash: hashCode(baseCode),
        baseCode,
        status: "open",
        aiApproved: false,
        aiScore: null,
        aiReasons: [],
        createdAt: new Date().toISOString(),
      };

      let next = withPullRequest(state, pr);
      next = withNotification(
        next,
        gitNotice(clientIdRef.current, pr.author, "pr", `Opened PR “${title}” from ${branchName}`),
      );
      writeGitState(doc, next, "git-pr-open");
      setGitError(null);
      showToast("Pull request opened for AI review");
    },
    [canEdit, currentBranch, doc, showToast],
  );

  const reviewPr = useCallback(
    async (prId: string) => {
      if (!doc || !token) {
        setGitError("Waiting for the room connection.");
        return;
      }

      const state = readGitState(doc);
      const pr = state.pullRequests.find((item) => item.id === prId);
      if (!pr) return;

      const head = state.commits.find((commit) => commit.id === pr.sourceCommitId);
      if (!head?.code) {
        setGitError("The PR code is not available for review.");
        return;
      }

      const shared = doc.getText(Y_TEXT_KEY).toString();
      if (prBaseChanged(pr, shared)) {
        setGitError("Rebase this PR onto the shared code before asking AI to review it.");
        return;
      }

      const preview = prMergePreview(pr, state, shared);
      if (preview && !preview.clean) {
        setGitError("Resolve the merge conflicts before asking AI to review this PR.");
        return;
      }

      const before = pr.baseCode ?? shared;
      if (before.length > GIT_REVIEW_MAX_CHARS || head.code.length > GIT_REVIEW_MAX_CHARS) {
        setGitError(
          `AI review supports at most ${GIT_REVIEW_MAX_CHARS.toLocaleString()} characters per version.`,
        );
        return;
      }

      setGitBusy("AI is reviewing this merge…");
      setGitError(null);

      try {
        const response = await fetch(withBasePath("/api/git/ai-review"), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            roomId: slug,
            language,
            title: pr.title,
            before,
            after: head.code,
          }),
        });

        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          approved?: boolean;
          score?: number;
          reasons?: string[];
          error?: string;
        };
        if (!response.ok || !data.ok) {
          throw new Error(data.error ?? "The AI review failed");
        }

        const latest = readGitState(doc);
        const latestPr = latest.pullRequests.find((item) => item.id === prId);
        if (!latestPr || latestPr.status !== "open") return;

        if (
          latestPr.sourceCommitId !== pr.sourceCommitId ||
          latestPr.baseHash !== pr.baseHash ||
          prBaseChanged(latestPr, doc.getText(Y_TEXT_KEY).toString())
        ) {
          setGitError("This PR changed during the AI review. Review it again.");
          return;
        }

        const approved = data.approved === true;
        const score =
          typeof data.score === "number" && Number.isFinite(data.score)
            ? Math.max(0, Math.min(100, Math.round(data.score)))
            : null;
        const reasons = Array.isArray(data.reasons)
          ? data.reasons
              .filter(
                (reason): reason is string =>
                  typeof reason === "string" && reason.trim().length > 0,
              )
              .slice(0, 3)
          : [];
        const finalReasons =
          reasons.length > 0 ? reasons : [approved ? "Looks good." : "No reasons provided."];
        const reviewedAt = new Date().toISOString();

        let next = withPullRequest(latest, {
          ...latestPr,
          aiApproved: approved,
          aiScore: score,
          aiReasons: finalReasons,
          reviewedAt,
        });
        next = withNotification(
          next,
          gitNotice(
            clientIdRef.current,
            userNameRef.current || "Guest",
            "review",
            `AI ${approved ? "approved" : "rejected"} PR “${latestPr.title}”`,
          ),
        );
        writeGitState(doc, next, "git-review");
        showToast(approved ? "AI approved the merge" : "AI rejected the merge");
      } catch (caught) {
        setGitError(caught instanceof Error ? caught.message : "The AI review failed");
      } finally {
        setGitBusy(null);
      }
    },
    [doc, language, showToast, slug, token],
  );

  const mergePr = useCallback(
    (prId: string) => {
      if (!doc || !canEdit) return;

      const state = readGitState(doc);
      const pr = state.pullRequests.find((item) => item.id === prId);
      if (!pr) {
        setGitError("That pull request no longer exists.");
        return;
      }

      const shared = doc.getText(Y_TEXT_KEY).toString();
      if (!canMergePr(pr, hashCode(shared))) {
        setGitError(
          "Merge blocked: AI approval is required and the shared code must match the PR base.",
        );
        return;
      }

      const preview = prMergePreview(pr, state, shared);
      if (preview && !preview.clean) {
        setGitError("Resolve the merge conflicts before merging this PR.");
        return;
      }

      const head = state.commits.find((commit) => commit.id === pr.sourceCommitId);
      const mergedCode = preview?.code ?? head?.code;
      if (!mergedCode) {
        setGitError("The PR code is not available for merge.");
        return;
      }

      const mergedAt = new Date().toISOString();
      const main = state.branches[GIT_BRANCH_MAIN] ?? {
        name: GIT_BRANCH_MAIN,
        headCommitId: null,
        updatedAt: mergedAt,
      };

      replaceText(doc.getText(Y_TEXT_KEY), mergedCode, "git-merge");

      let next = withBranch(state, {
        ...main,
        headCommitId: pr.sourceCommitId,
        updatedAt: mergedAt,
      });
      next = withPullRequest(next, { ...pr, status: "merged", mergedAt });
      next = withNotification(
        next,
        gitNotice(
          clientIdRef.current,
          userNameRef.current || "Guest",
          "merge",
          `Merged PR “${pr.title}” into ${GIT_BRANCH_MAIN}`,
        ),
      );
      writeGitState(doc, next, "git-merge");
      setGitError(null);
      showToast(`Merged into ${GIT_BRANCH_MAIN}`);
    },
    [canEdit, doc, showToast],
  );

  const checkoutBranch = useCallback(
    (rawBranch: string) => {
      if (!doc || !draft || !canEdit) return;

      const branchName = normalizeBranchName(rawBranch);
      const state = readGitState(doc);
      const branch = state.branches[branchName];
      if (!branch) {
        setGitError(`Branch ${branchName} does not exist.`);
        return;
      }

      let code = doc.getText(Y_TEXT_KEY).toString();
      const pending = pendingCommits[branchName];
      if (pending) {
        code = pending.code;
      } else if (branchName !== GIT_BRANCH_MAIN && branch.headCommitId) {
        const head = state.commits.find((commit) => commit.id === branch.headCommitId);
        if (typeof head?.code === "string") code = head.code;
      }

      draft.doc.transact(() => {
        draft.text.delete(0, draft.text.length);
        if (code) draft.text.insert(0, code);
      }, "git-checkout");
      saveDraftDoc(slug, clientIdRef.current, draft.doc);
      setCurrentBranch(branchName);
      setMode("draft");
      setGitError(null);
      showToast(`Checked out ${branchName}`);
    },
    [canEdit, doc, draft, pendingCommits, showToast, slug],
  );

  const deleteBranch = useCallback(
    (rawBranch: string) => {
      if (!doc || !canEdit) return;

      const branchName = normalizeBranchName(rawBranch);
      if (branchName === GIT_BRANCH_MAIN) {
        setGitError("The main branch cannot be deleted.");
        return;
      }

      const state = readGitState(doc);
      if (!state.branches[branchName]) {
        setGitError(`Branch ${branchName} does not exist.`);
        return;
      }

      const branchInUse = state.pullRequests.some(
        (pr) =>
          pr.status === "open" && (pr.sourceBranch === branchName || pr.baseBranch === branchName),
      );
      if (branchInUse) {
        setGitError("That branch is used by an open pull request.");
        return;
      }

      let next = withBranchDeleted(state, branchName);
      next = withNotification(
        next,
        gitNotice(
          clientIdRef.current,
          userNameRef.current || "Guest",
          "branch",
          `Deleted branch ${branchName}`,
        ),
      );
      writeGitState(doc, next, "git-branch-delete");
      setPendingCommits((current) => {
        const updated = { ...current };
        delete updated[branchName];
        return updated;
      });

      if (currentBranch === branchName) {
        setCurrentBranch(GIT_BRANCH_MAIN);
        if (draft) {
          const shared = doc.getText(Y_TEXT_KEY).toString();
          draft.doc.transact(() => {
            draft.text.delete(0, draft.text.length);
            if (shared) draft.text.insert(0, shared);
          }, "git-branch-delete-draft");
          saveDraftDoc(slug, clientIdRef.current, draft.doc);
          setMode("draft");
        }
      }

      setGitError(null);
      showToast(`Deleted ${branchName}`);
    },
    [canEdit, currentBranch, doc, draft, showToast, slug],
  );

  const updatePrBase = useCallback(
    (prId: string) => {
      if (!doc || !canEdit) return;

      const state = readGitState(doc);
      const pr = state.pullRequests.find((item) => item.id === prId);
      if (!pr || pr.status !== "open") {
        setGitError("That pull request is not open.");
        return;
      }

      const shared = doc.getText(Y_TEXT_KEY).toString();
      if (!prBaseChanged(pr, shared)) {
        showToast("This PR is already based on the shared code");
        return;
      }

      const actor = userNameRef.current || "Guest";
      const rebased = rebasePrOntoCode(pr, state, shared, (code, parentId) => {
        const at = new Date().toISOString();
        return {
          id: makeCommitId(`${clientIdRef.current}:${pr.id}:rebase:${at}:${Math.random()}`),
          message: `Rebase ${pr.title} onto shared`,
          author: actor,
          codeHash: hashCode(code),
          code,
          packages: [],
          createdAt: at,
          parentId,
          branch: pr.sourceBranch,
        };
      });

      if (!rebased.merge.clean) {
        setGitError(
          pr.baseCode
            ? "Rebase found conflicts. Resolve them before syncing this PR."
            : "This PR has no saved base code. Reopen it to continue.",
        );
        return;
      }

      const next = withNotification(
        rebased.state,
        gitNotice(
          clientIdRef.current,
          actor,
          "pr",
          `Rebased PR “${pr.title}” onto the shared code`,
        ),
      );
      writeGitState(doc, next, "git-pr-rebase");
      setPendingCommits((current) => {
        const updated = { ...current };
        delete updated[pr.sourceBranch];
        return updated;
      });
      setGitError(null);
      showToast("PR rebased — AI review required again");
    },
    [canEdit, doc, showToast],
  );

  const resolvePrConflicts = useCallback(
    (prId: string, code: string) => {
      if (!doc || !canEdit) return;

      if (!code.trim()) {
        setGitError("The resolved code is empty.");
        return;
      }
      if (hasConflictMarkers(code)) {
        setGitError("Remove all conflict markers before publishing the resolution.");
        return;
      }
      if (code.length > MAX_CODE_CHARS) {
        setGitError(`Resolved code is limited to ${MAX_CODE_CHARS.toLocaleString()} characters.`);
        return;
      }

      const state = readGitState(doc);
      const pr = state.pullRequests.find((item) => item.id === prId);
      if (!pr || pr.status !== "open") {
        setGitError("That pull request is not open.");
        return;
      }

      const shared = doc.getText(Y_TEXT_KEY).toString();
      if (prBaseChanged(pr, shared)) {
        setGitError("Rebase this PR onto the shared code before resolving conflicts.");
        return;
      }

      const head = state.commits.find((commit) => commit.id === pr.sourceCommitId);
      if (!head?.code) {
        setGitError("The PR code is not available for resolution.");
        return;
      }

      const at = new Date().toISOString();
      const actor = userNameRef.current || "Guest";
      const resolved: GitCommit = {
        id: makeCommitId(`${clientIdRef.current}:${pr.id}:resolve:${at}:${Math.random()}`),
        message: `Resolve conflicts in ${pr.title}`,
        author: actor,
        codeHash: hashCode(code),
        code,
        packages: [],
        createdAt: at,
        parentId: pr.sourceCommitId,
        branch: pr.sourceBranch,
      };

      let next = withCommit(state, resolved);
      next = withBranch(next, {
        name: pr.sourceBranch,
        headCommitId: resolved.id,
        updatedAt: at,
      });
      next = withPullRequest(next, updatePrHead(refreshPrBase(pr, shared), resolved.id));
      next = withNotification(
        next,
        gitNotice(
          clientIdRef.current,
          actor,
          "pr",
          `Published a conflict resolution for PR “${pr.title}”`,
        ),
      );
      writeGitState(doc, next, "git-pr-resolve");
      setPendingCommits((current) => {
        const updated = { ...current };
        delete updated[pr.sourceBranch];
        return updated;
      });
      setGitError(null);
      showToast("Resolution published — AI review required again");
    },
    [canEdit, doc, showToast],
  );

  const cherryPick = useCallback(
    (commitId: string) => {
      if (!doc || !draft || !canEdit) return;

      const branchName = normalizeBranchName(currentBranch);
      if (pendingCommits[branchName]) {
        setGitError("Commit or push the pending branch change before cherry-picking.");
        return;
      }

      const state = readGitState(doc);
      const source = state.commits.find((commit) => commit.id === commitId);
      const sourceCode = source?.code;
      if (!source || typeof sourceCode !== "string") {
        setGitError("Only published commits can be cherry-picked.");
        return;
      }

      const actor = userNameRef.current || "Guest";
      const at = new Date().toISOString();
      const picked = cherryPickCommit(
        state,
        source,
        branchName,
        state.branches[branchName]?.headCommitId ?? null,
        (code, parentId) => ({
          id: makeCommitId(`${clientIdRef.current}:${commitId}:cherry:${at}:${Math.random()}`),
          message: `Cherry-pick: ${source.message}`,
          author: actor,
          codeHash: hashCode(code),
          code,
          packages: [...source.packages],
          createdAt: at,
          parentId,
          branch: branchName,
        }),
      );

      if (!picked) return;

      const next = withNotification(
        picked.state,
        gitNotice(
          clientIdRef.current,
          actor,
          "commit",
          `Cherry-picked “${source.message}” into ${branchName}`,
        ),
      );
      writeGitState(doc, next, "git-cherry-pick");
      setPendingCommits((current) => ({
        ...current,
        [branchName]: { commit: picked.commit, code: sourceCode },
      }));

      draft.doc.transact(() => {
        draft.text.delete(0, draft.text.length);
        if (sourceCode) draft.text.insert(0, sourceCode);
      }, "git-cherry-pick");
      saveDraftDoc(slug, clientIdRef.current, draft.doc);
      setMode("draft");
      setGitError(null);
      showToast("Cherry-picked into draft — push to publish");
    },
    [canEdit, currentBranch, doc, draft, pendingCommits, showToast, slug],
  );

  const activeBranch = normalizeBranchName(currentBranch);
  const hasPendingCommit = Boolean(pendingCommits[activeBranch]);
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
            <button
              type="button"
              className="btn btn-ghost flex-1 gap-1.5 px-2 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
              data-active={panel === "git"}
              onClick={() => setPanel("git")}
            >
              <IconHistory width={14} height={14} />
              Git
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
            ) : panel === "versions" ? (
              <VersionsPanel
                roomSlug={slug}
                token={token}
                canEdit={canEdit}
                doc={doc}
                onRestore={restore}
              />
            ) : (
              <GitPanel
                gitState={gitState}
                mode={mode}
                onModeChange={changeMode}
                canEdit={canEdit}
                draftCode={draftCode}
                sharedCode={sharedCode}
                currentBranch={currentBranch}
                currentCommitId={
                  pendingCommits[activeBranch]?.commit.id ??
                  gitState.branches[activeBranch]?.headCommitId ??
                  null
                }
                hasPendingCommit={hasPendingCommit}
                busy={gitBusy}
                error={gitError}
                onBranchChange={setCurrentBranch}
                onCheckout={checkoutBranch}
                onDeleteBranch={deleteBranch}
                onPull={pullDraft}
                onCommit={commitDraft}
                onPush={pushBranch}
                onCherryPick={cherryPick}
                onOpenPr={openPr}
                onUpdatePrBase={updatePrBase}
                onResolvePr={resolvePrConflicts}
                onReviewPr={(prId) => void reviewPr(prId)}
                onMergePr={mergePr}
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
