import {
  matchPistonRuntime,
  runnerLanguageFor,
  type PistonRuntimeInfo,
  type RunnerLanguage,
} from "./runtime-catalog";
import { planPackages, type RunnerFile } from "./runtime-packages";

export interface RunRuntime extends RunnerLanguage {
  version: string;
}

export function runtimeFor(language: string): RunRuntime | null {
  const entry = runnerLanguageFor(language);
  return entry ? { ...entry, version: "*" } : null;
}

export function isRunnable(language: string): boolean {
  return runnerLanguageFor(language) !== null;
}

interface JavaScanState {
  blockComment: boolean;
  textBlock: boolean;
}

function scanJavaBraces(line: string, state: JavaScanState): number {
  let delta = 0;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (state.textBlock) {
      if (line.slice(index, index + 3) === '"""') {
        state.textBlock = false;
        index += 2;
      }
      continue;
    }

    if (state.blockComment) {
      if (char === "*" && next === "/") {
        state.blockComment = false;
        index += 1;
      }
      continue;
    }

    if (char === "/" && next === "/") break;
    if (char === "/" && next === "*") {
      state.blockComment = true;
      index += 1;
      continue;
    }

    if (line.slice(index, index + 3) === '"""') {
      state.textBlock = true;
      index += 2;
      continue;
    }

    if (char === '"' || char === "'") {
      index += 1;
      while (index < line.length) {
        if (line[index] === "\\") {
          index += 2;
          continue;
        }
        if (line[index] === char) break;
        index += 1;
      }
      continue;
    }

    if (char === "{") delta += 1;
    else if (char === "}") delta -= 1;
  }

  return delta;
}

const JAVA_TOP_LEVEL_PUBLIC =
  /^(\s*)public(\s+)((?:final\s+|abstract\s+|sealed\s+|non-sealed\s+|strictfp\s+|static\s+)*)(class|interface|enum|record)\s+([A-Za-z_$][\w$]*)/;

export function stripPublicTopLevelType(source: string): string {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const state: JavaScanState = { blockComment: false, textBlock: false };
  let depth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (depth === 0 && !state.blockComment && !state.textBlock) {
      const match = JAVA_TOP_LEVEL_PUBLIC.exec(line);

      if (match && match[5] !== "prog") {
        const modifiers = match[3] ?? "";
        const keyword = match[4] ?? "";
        const name = match[5] ?? "";
        lines[index] =
          `${match[1] ?? ""}${modifiers}${keyword} ${name}${line.slice(match[0].length)}`;
      }
    }

    depth = Math.max(0, depth + scanJavaBraces(line, state));
  }

  return lines.join("\n");
}

export interface PreparedSource {
  code: string;
  note?: string;
}

export function prepareSource(language: string, code: string): PreparedSource {
  const id = runnerLanguageFor(language)?.id;

  if (id !== "java") return { code };

  const stripped = stripPublicTopLevelType(code);
  if (stripped === code) return { code };

  return {
    code: stripped,
    note: "The runner compiles this as prog.java, so the public modifier was dropped from the top-level class. The program behaves the same.",
  };
}

const buckets = new Map<string, number[]>();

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

const DEFAULT_RUNNER_API_URL = "https://emkc.org/api/v2/piston";
const RUNTIME_CACHE_MS = 600_000;

interface RuntimeCache {
  expiresAt: number;
  value: PistonRuntimeInfo[] | null;
  pending: Promise<PistonRuntimeInfo[]> | null;
}

const runtimeCache: RuntimeCache = { expiresAt: 0, value: null, pending: null };

export class RunnerError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "RunnerError";
    this.status = status;
  }
}

function runnerBaseUrl(): string {
  return (process.env.RUNNER_API_URL || DEFAULT_RUNNER_API_URL).replace(/\/+$/, "");
}

function asRuntimeInfo(value: unknown): PistonRuntimeInfo | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.language !== "string" || typeof item.version !== "string") return null;

  return {
    language: item.language,
    version: item.version,
    aliases: Array.isArray(item.aliases)
      ? item.aliases.filter((alias): alias is string => typeof alias === "string")
      : [],
    runtime: typeof item.runtime === "string" ? item.runtime : undefined,
  };
}

export async function loadPistonRuntimes(signal?: AbortSignal): Promise<PistonRuntimeInfo[]> {
  const now = Date.now();
  if (runtimeCache.value && runtimeCache.expiresAt > now) return runtimeCache.value;
  if (runtimeCache.pending) return runtimeCache.pending;

  const pending = (async () => {
    const response = await fetch(`${runnerBaseUrl()}/runtimes`, {
      headers: { accept: "application/json", "user-agent": "CodEX-console/1.0" },
      signal,
      cache: "no-store",
    });

    if (!response.ok) throw new Error(`Runner runtime list failed (${response.status})`);

    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error("Runner runtime list was malformed");

    const runtimes = data
      .map(asRuntimeInfo)
      .filter((runtime): runtime is PistonRuntimeInfo => runtime !== null);

    runtimeCache.value = runtimes;
    runtimeCache.expiresAt = Date.now() + RUNTIME_CACHE_MS;
    return runtimes;
  })();

  runtimeCache.pending = pending;

  try {
    return await pending;
  } finally {
    runtimeCache.pending = null;
  }
}

export type ResolutionStatus = "resolved" | "unsupported" | "list-unavailable";

export interface ResolvedRunner {
  status: ResolutionStatus;
  language: string;
  version: string;
}

export async function resolvePistonRuntime(
  entry: RunnerLanguage,
  signal?: AbortSignal,
): Promise<ResolvedRunner> {
  try {
    const runtimes = await loadPistonRuntimes(signal);
    const match = matchPistonRuntime(entry, runtimes);

    if (match) {
      return { status: "resolved", language: entry.pistonLanguage, version: match.version };
    }

    return { status: "unsupported", language: entry.pistonLanguage, version: "*" };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { status: "list-unavailable", language: entry.pistonLanguage, version: "*" };
  }
}

function sourceFileName(entry: RunnerLanguage): string {
  return entry.id === "java" ? "prog.java" : `main.${entry.extension}`;
}

interface PistonSection {
  stdout?: string;
  stderr?: string;
  output?: string;
  code?: number | null;
  signal?: string | null;
}

interface PistonExecuteResponse {
  run?: PistonSection;
  compile?: PistonSection;
  message?: string;
}

function asSection(value: unknown): PistonSection | undefined {
  if (!value || typeof value !== "object") return undefined;
  const section = value as Record<string, unknown>;
  return {
    stdout: typeof section.stdout === "string" ? section.stdout : "",
    stderr: typeof section.stderr === "string" ? section.stderr : "",
    output: typeof section.output === "string" ? section.output : "",
    code: typeof section.code === "number" ? section.code : null,
    signal: typeof section.signal === "string" ? section.signal : null,
  };
}

function runnerMessage(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const message = (value as Record<string, unknown>).message;
  return typeof message === "string" ? truncate(message.trim(), 240) : "";
}

async function executePiston(
  entry: RunnerLanguage,
  resolved: ResolvedRunner,
  prepared: PreparedSource,
  stdin: string,
  files: RunnerFile[],
  signal: AbortSignal,
): Promise<PistonExecuteResponse> {
  const response = await fetch(`${runnerBaseUrl()}/execute`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": "CodEX-console/1.0",
    },
    body: JSON.stringify({
      language: resolved.language,
      version: resolved.version,
      files: [{ name: sourceFileName(entry), content: prepared.code }, ...files],
      stdin,
      compile_timeout: 10_000,
      run_timeout: 5_000,
    }),
    signal,
  });

  const data = (await response.json().catch(() => ({}))) as PistonExecuteResponse;
  if (!response.ok) {
    const detail = runnerMessage(data);

    if (resolved.status === "list-unavailable") {
      throw new RunnerError(
        `The external runner could not run ${entry.label}. Its runtime list is unavailable, so the version could not be verified.${
          detail ? ` Runner said: ${detail}` : ""
        }`,
        502,
      );
    }

    if (response.status === 429) {
      throw new RunnerError("The shared code runner is busy. Try again in a few seconds.", 429);
    }

    throw new RunnerError(detail || `The code runner rejected the request (${response.status})`);
  }

  return data;
}

export interface RunRequest {
  language: string;
  code: string;
  stdin?: string;
  packages?: string[];
}

export interface RunResult {
  ok: true;
  stdout: string;
  stderr: string;
  output: string;
  exitCode: number | null;
  signal: string | null;
  compileOutput: string;
  language: string;
  version: string;
  note?: string;
  packages: string[];
  runner: "piston";
}

export async function runSource(input: RunRequest): Promise<RunResult> {
  const entry = runnerLanguageFor(input.language);
  if (!entry) {
    throw new RunnerError(`Running ${input.language} is not supported in the console yet`, 400);
  }

  const plan = planPackages(input.language, input.packages);
  if (!plan.ok) throw new RunnerError(plan.error ?? "Invalid package selection", 422);

  const prepared = prepareSource(input.language, input.code);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

  try {
    const resolved = await resolvePistonRuntime(entry, controller.signal);

    if (resolved.status === "unsupported") {
      throw new RunnerError(`The external runner does not currently provide ${entry.label}.`, 400);
    }

    const response = await executePiston(
      entry,
      resolved,
      prepared,
      input.stdin ?? "",
      plan.files,
      controller.signal,
    );

    const run = asSection(response.run);
    const compile = asSection(response.compile);
    const stdout = truncate(run?.stdout ?? "");
    const stderr = truncate(run?.stderr ?? "");
    const exitCode = run?.code ?? null;
    const compileFailed = compile?.code != null && compile.code !== 0;
    const compileOutput = truncate(
      compile?.stderr ||
        (compileFailed || (exitCode !== 0 && !stdout) ? compile?.output || "" : ""),
    );

    const notes = [prepared.note, plan.note].filter(
      (value): value is string => typeof value === "string" && value.trim().length > 0,
    );
    if (resolved.status === "list-unavailable") {
      notes.unshift(
        "The runner runtime list was unavailable, so the default version was requested.",
      );
    }

    return {
      ok: true,
      stdout,
      stderr,
      output: truncate(run?.output || [stdout, stderr].filter(Boolean).join("\n")),
      exitCode,
      signal: run?.signal || null,
      compileOutput,
      language: entry.label,
      version: resolved.version,
      note: notes.length > 0 ? notes.join(" ") : undefined,
      packages: plan.packages,
      runner: "piston",
    };
  } finally {
    clearTimeout(timer);
  }
}
