import { MANIFEST_FILES } from "./allowlist.js";
import type { RunnerFile } from "./types.js";

export interface ExecutionPlan {
  command: string;
  args: string[];
  runtime: string;
  source: RunnerFile;
  needsPythonPath: boolean;
}

export type PlanResult<T> = { ok: true; value: T } | { ok: false; error: string };

interface CommandSpec {
  extension: string;
  command: string;
  args: string[];
  runtime: string;
  needsPythonPath: boolean;
}

const NODE: CommandSpec = {
  extension: "js",
  command: process.execPath,
  args: [],
  runtime: "node",
  needsPythonPath: false,
};

const NODE_TS: CommandSpec = {
  extension: "ts",
  command: process.execPath,
  args: ["--experimental-strip-types"],
  runtime: "node",
  needsPythonPath: false,
};

const PYTHON: CommandSpec = {
  extension: "py",
  command: "python3",
  args: [],
  runtime: "python3",
  needsPythonPath: true,
};

const BASH: CommandSpec = {
  extension: "sh",
  command: "bash",
  args: [],
  runtime: "bash",
  needsPythonPath: false,
};

const COMMANDS: Readonly<Record<string, CommandSpec>> = Object.freeze({
  javascript: NODE,
  js: NODE,
  jsx: NODE,
  node: NODE,
  nodejs: NODE,
  mjs: NODE,
  cjs: NODE,
  typescript: NODE_TS,
  ts: NODE_TS,
  tsx: NODE_TS,
  python: PYTHON,
  python3: PYTHON,
  py: PYTHON,
  py3: PYTHON,
  bash: BASH,
  sh: BASH,
  shell: BASH,
});

export function normalizeFiles(raw: unknown): PlanResult<RunnerFile[]> {
  if (!Array.isArray(raw)) return { ok: false, error: "files must be an array." };
  if (raw.length === 0) return { ok: false, error: "At least one file is required." };
  if (raw.length > 8) return { ok: false, error: "At most 8 files are allowed." };

  const files: RunnerFile[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      return { ok: false, error: "Each file must be an object." };
    }

    const file = item as Record<string, unknown>;
    if (typeof file.name !== "string" || typeof file.content !== "string") {
      return { ok: false, error: "Each file needs a string name and content." };
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(file.name) || file.name.includes("..")) {
      return { ok: false, error: `Invalid file name: ${file.name}` };
    }
    if (file.content.length > 100_000) {
      return { ok: false, error: `File ${file.name} is too large.` };
    }
    if (seen.has(file.name)) {
      return { ok: false, error: `File ${file.name} was provided more than once.` };
    }

    seen.add(file.name);
    files.push({ name: file.name, content: file.content });
  }

  return { ok: true, value: files };
}

function normalizeArgs(raw: unknown): PlanResult<string[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "args must be an array." };
  if (raw.length > 16) return { ok: false, error: "At most 16 arguments are allowed." };

  const args: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.length > 200 || item.includes("\0")) {
      return { ok: false, error: "Arguments must be short strings without null bytes." };
    }
    args.push(item);
  }

  return { ok: true, value: args };
}

export function buildExecution(
  files: RunnerFile[],
  language: string,
  rawArgs?: unknown,
): PlanResult<ExecutionPlan> {
  const spec = COMMANDS[language.trim().toLowerCase()];
  if (!spec) {
    return {
      ok: false,
      error: `The self-hosted runner does not provide ${language}. Use the fallback runner for this language.`,
    };
  }

  const source =
    files.find((file) => file.name === `main.${spec.extension}`) ??
    files.find((file) => file.name.endsWith(`.${spec.extension}`)) ??
    files[0];
  if (!source || MANIFEST_FILES.has(source.name)) {
    return { ok: false, error: `No ${spec.extension} source file was provided.` };
  }

  const args = normalizeArgs(rawArgs);
  if (!args.ok) return args;

  return {
    ok: true,
    value: {
      command: spec.command,
      args: [...spec.args, source.name, ...args.value],
      runtime: spec.runtime,
      source,
      needsPythonPath: spec.needsPythonPath,
    },
  };
}
