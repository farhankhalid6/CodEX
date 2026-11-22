/**
 * Language mapping for the optional console. Execution is delegated to the
 * free, keyless Wandbox compiler service (https://wandbox.org).
 */

export interface RunRuntime {
  /** Wandbox compiler id. */
  id: string;
  label: string;
  version: string;
}

export const RUN_RUNTIMES: Record<string, RunRuntime> = {
  javascript: { id: "nodejs-20.17.0", label: "Node.js", version: "20.17.0" },
  typescript: { id: "typescript-5.6.2", label: "TypeScript", version: "5.6.2" },
  python: { id: "cpython-3.12.16", label: "CPython", version: "3.12.16" },
  java: { id: "openjdk-jdk-21+35", label: "OpenJDK", version: "21" },
  csharp: { id: "mono-6.12.0.199", label: "Mono C#", version: "6.12" },
  cpp: { id: "gcc-13.2.0", label: "GCC (C++)", version: "13.2.0" },
  c: { id: "gcc-13.2.0-c", label: "GCC (C)", version: "13.2.0" },
  go: { id: "go-1.23.12", label: "Go", version: "1.23.12" },
  rust: { id: "rust-1.100.0", label: "Rust", version: "1.100.0" },
  php: { id: "php-8.3.12", label: "PHP", version: "8.3.12" },
  ruby: { id: "ruby-3.4.9", label: "Ruby", version: "3.4.9" },
  swift: { id: "swift-6.0.1", label: "Swift", version: "6.0.1" },
  shell: { id: "bash", label: "Bash", version: "5" },
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  jsx: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  "c++": "cpp",
  cs: "csharp",
  "c#": "csharp",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  rs: "rust",
  kt: "kotlin",
  rb: "ruby",
};

export function runtimeFor(language: string): RunRuntime | null {
  const id = ALIASES[language.trim().toLowerCase()] ?? language.trim().toLowerCase();
  return RUN_RUNTIMES[id] ?? null;
}

export function isRunnable(language: string): boolean {
  return runtimeFor(language) !== null;
}

const buckets = new Map<string, number[]>();

/** Best-effort in-process limiter; Wandbox also rate-limits upstream. */
export function allowRun(key: string, limit = 10, windowMs = 60_000): boolean {
  const now = Date.now();

  if (buckets.size > 5_000) buckets.clear();

  const recent = (buckets.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    buckets.set(key, recent);
    return false;
  }

  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export const MAX_RUN_CHARS = 100_000;
export const MAX_OUTPUT_CHARS = 24_000;

export function truncate(value: string, limit = MAX_OUTPUT_CHARS): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n… output truncated (${value.length.toLocaleString()} characters)`;
}
