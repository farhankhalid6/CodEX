import * as Y from "yjs";
import { Y_TEXT_KEY } from "@codex/shared";
import { base64ToBytes, bytesToBase64 } from "@/lib/base64";

const DRAFT_KEY_PREFIX = "codeshare:draft:";

export interface DraftDoc {
  doc: Y.Doc;
  text: Y.Text;
}

function draftKey(roomSlug: string, clientId: string): string {
  return `${DRAFT_KEY_PREFIX}${roomSlug}:${clientId}`;
}

function draftStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadDraftDoc(roomSlug: string, clientId: string): DraftDoc {
  const doc = new Y.Doc();
  const text = doc.getText(Y_TEXT_KEY);
  const storage = clientId ? draftStorage() : null;

  if (storage) {
    try {
      const stored = storage.getItem(draftKey(roomSlug, clientId));
      if (stored) Y.applyUpdate(doc, base64ToBytes(stored), "draft-load");
    } catch {}
  }

  return { doc: doc as Y.Doc, text: text as Y.Text };
}

export function saveDraftDoc(roomSlug: string, clientId: string, doc: Y.Doc): void {
  const storage = clientId ? draftStorage() : null;
  if (!storage) return;

  try {
    storage.setItem(draftKey(roomSlug, clientId), bytesToBase64(Y.encodeStateAsUpdate(doc)));
  } catch {}
}

export function clearDraftDoc(roomSlug: string, clientId: string): void {
  const storage = clientId ? draftStorage() : null;
  if (!storage) return;

  try {
    storage.removeItem(draftKey(roomSlug, clientId));
  } catch {}
}
