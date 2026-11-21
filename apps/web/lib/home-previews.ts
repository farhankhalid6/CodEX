import type { Language } from "@codex/shared";

export interface LanguagePreview {
  file: string;
  extension: string;
  lines: [string, string, string];
}

/** Three-line previews used by the landing page's live code widget. */
export const LANGUAGE_PREVIEWS: Record<Language, LanguagePreview> = {
  javascript: {
    file: "main.js",
    extension: ".js",
    lines: [
      "function syncRoom(roomId, user) {",
      "  return connect(roomId, { cursor: user });",
      "}",
    ],
  },
  typescript: {
    file: "index.ts",
    extension: ".ts",
    lines: [
      "export function syncRoom(id: string): Room {",
      "  return RoomClient.connect(id);",
      "}",
    ],
  },
  python: {
    file: "app.py",
    extension: ".py",
    lines: [
      "def sync_room(room_id: str, user: str):",
      "    return Room.connect(room_id, user=user)",
      "# live cursor stream active",
    ],
  },
  java: {
    file: "Main.java",
    extension: ".java",
    lines: ["public class RoomSync {", "  public static void join(String code) {}", "}"],
  },
  csharp: {
    file: "Program.cs",
    extension: ".cs",
    lines: [
      "public record Room(string Code, string Owner);",
      'var session = Room.Connect("CX-94F2");',
      "// ready",
    ],
  },
  cpp: {
    file: "main.cpp",
    extension: ".cpp",
    lines: ["auto connect(std::string_view code) {", "  return RoomSession::open(code);", "}"],
  },
  c: {
    file: "main.c",
    extension: ".c",
    lines: ["int join_room(const char *code) {", "  return codex_connect(code);", "}"],
  },
  go: {
    file: "main.go",
    extension: ".go",
    lines: ["func JoinRoom(code string) error {", "  return codex.Dial(code)", "}"],
  },
  rust: {
    file: "main.rs",
    extension: ".rs",
    lines: ["pub fn join_room(code: &str) -> Result<()> {", "  codex::connect(code)", "}"],
  },
  php: {
    file: "index.php",
    extension: ".php",
    lines: ["function joinRoom(string $code): Session {", "  return Codex::connect($code);", "}"],
  },
  ruby: {
    file: "room.rb",
    extension: ".rb",
    lines: ["def join_room(code)", "  Codex::Client.connect(code)", "end"],
  },
  swift: {
    file: "Room.swift",
    extension: ".swift",
    lines: ["func joinRoom(code: String) async throws {", "  try await Codex.connect(code)", "}"],
  },
  kotlin: {
    file: "Main.kt",
    extension: ".kt",
    lines: ["fun joinRoom(code: String): Session {", "  return Codex.connect(code)", "}"],
  },
  html: {
    file: "index.html",
    extension: ".html",
    lines: ['<section data-room="CX-94F2">', "  <h1>CodEX Live Workspace</h1>", "</section>"],
  },
  css: {
    file: "styles.css",
    extension: ".css",
    lines: [".codex-editor {", "  display: grid; gap: 16px;", "}"],
  },
  json: {
    file: "room.json",
    extension: ".json",
    lines: ["{", '  "room": "CX-94F2", "ttl": "7d"', "}"],
  },
  yaml: {
    file: "codex.yml",
    extension: ".yml",
    lines: ["room:", "  code: CX-94F2", "  expires_in: 7d"],
  },
  markdown: {
    file: "README.md",
    extension: ".md",
    lines: ["# CodEX Session Notes", "- Synced editing enabled", "- Expires in 7 Days"],
  },
  sql: {
    file: "query.sql",
    extension: ".sql",
    lines: ["SELECT room_code, language", "FROM active_rooms", "WHERE expires_at > NOW();"],
  },
  shell: {
    file: "init.sh",
    extension: ".sh",
    lines: ["#!/usr/bin/env bash", 'codex join CX-94F2 --user "Alex"', 'echo "Connected"'],
  },
  dockerfile: {
    file: "Dockerfile",
    extension: "DF",
    lines: ["FROM node:20-alpine", "WORKDIR /codex-room", 'CMD ["codex", "serve"]'],
  },
  plaintext: {
    file: "notes.txt",
    extension: ".txt",
    lines: ["Session: CX-94F2", "Host: Team NullYex", "Status: Ready for collaborators"],
  },
};
