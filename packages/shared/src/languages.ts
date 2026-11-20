/**
 * Languages offered by the editor. These are Monaco language ids, so the
 * client can pass them straight to `monaco.editor.setModelLanguage`.
 */
export const LANGUAGES = [
  "javascript",
  "typescript",
  "python",
  "java",
  "csharp",
  "cpp",
  "c",
  "go",
  "rust",
  "php",
  "ruby",
  "swift",
  "kotlin",
  "html",
  "css",
  "json",
  "yaml",
  "markdown",
  "sql",
  "shell",
  "dockerfile",
  "plaintext",
] as const;

export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LANGUAGE: Language = "javascript";

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  java: "Java",
  csharp: "C#",
  cpp: "C++",
  c: "C",
  go: "Go",
  rust: "Rust",
  php: "PHP",
  ruby: "Ruby",
  swift: "Swift",
  kotlin: "Kotlin",
  html: "HTML",
  css: "CSS",
  json: "JSON",
  yaml: "YAML",
  markdown: "Markdown",
  sql: "SQL",
  shell: "Shell",
  dockerfile: "Dockerfile",
  plaintext: "Plain text",
};

/** File extension used by the download button (no leading dot). */
export const FILE_EXTENSIONS: Record<Language, string> = {
  javascript: "js",
  typescript: "ts",
  python: "py",
  java: "java",
  csharp: "cs",
  cpp: "cpp",
  c: "c",
  go: "go",
  rust: "rs",
  php: "php",
  ruby: "rb",
  swift: "swift",
  kotlin: "kt",
  html: "html",
  css: "css",
  json: "json",
  yaml: "yml",
  markdown: "md",
  sql: "sql",
  shell: "sh",
  dockerfile: "dockerfile",
  plaintext: "txt",
};

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

/** Best-effort language detection for pasted snippets. */
export function detectLanguage(code: string): Language {
  const sample = code.slice(0, 4000);
  const trimmed = sample.trim();

  if (/^<(!doctype|html)/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) return "html";
  if (/^package\s+\w+/m.test(sample) && /func\s+\w+\(/.test(sample)) return "go";
  if (/^fn\s+\w+\s*\(/m.test(sample) && /let\s+mut\s+/.test(sample)) return "rust";
  if (/^#include\s*</m.test(sample)) return sample.includes("std::") ? "cpp" : "c";
  if (/^\s*(public|private)\s+(class|interface)\s+\w+/m.test(sample)) return "java";
  if (/^\s*(using\s+System|namespace\s+\w+\s*\{)/m.test(sample)) return "csharp";
  if (/^\s*def\s+\w+\(.*\):/m.test(sample) || /^\s*from\s+\w+\s+import\s+/m.test(sample))
    return "python";
  if (/^\s*package\s+main\b/m.test(sample)) return "go";
  if (/^\s*(const|let|var|function|=>|import\s+.*from)/m.test(sample)) return "javascript";
  if (/^\s*(interface|type)\s+\w+\s*(=|\{)/m.test(sample)) return "typescript";
  if (/^\s*SELECT\s+.+\s+FROM\s+/im.test(sample)) return "sql";
  if (/^\s*(\$|#)\s*\w+/m.test(sample) || /^\s*(sudo|apt-get|npm|yarn)\s+/m.test(sample))
    return "shell";
  if (/^\s*FROM\s+\S+\s+AS\s+/im.test(sample)) return "dockerfile";
  if (/^\s*[{[][\s\S]*"[^"]+"\s*:/m.test(sample)) return "json";
  if (/^\s*[\w-]+:\s+\S/m.test(sample)) return "yaml";
  if (/^\s*#\s+\S/m.test(sample)) return "markdown";

  return "plaintext";
}
