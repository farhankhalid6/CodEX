import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  MANIFEST_FILES,
  ecosystemsForLanguage,
  renderManifest,
  resolvePackageRequest,
} from "./allowlist.js";
import { buildExecution, normalizeFiles } from "./commands.js";
import type { ExecutionOutcome, ExecuteRequest, ExecSection } from "./types.js";

const MAX_OUTPUT_CHARS = 24_000;
const RUN_TIMEOUT_MS = 10_000;
const INSTALL_TIMEOUT_MS = 40_000;
const MAX_STDIN_CHARS = 10_000;

interface ProcessResult {
  code: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  killed: boolean;
}

interface ProcessOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  stdin?: string;
}

function truncate(value: string, limit = MAX_OUTPUT_CHARS): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n… output truncated`;
}

function tail(value: string): string {
  return truncate(value.trim(), 1_200) || "no diagnostic output";
}

function runProcess(
  command: string,
  args: string[],
  options: ProcessOptions,
): Promise<ProcessResult> {
  return new Promise((resolvePromise) => {
    let stdout = "";
    let stderr = "";
    let settled = false;
    let killed = false;
    const limit = MAX_OUTPUT_CHARS;

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      killed = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);

    const append = (current: string, chunk: Buffer): string => {
      const next = current + chunk.toString("utf8");
      if (next.length > limit) {
        killed = true;
        child.kill("SIGKILL");
        return next.slice(0, limit);
      }
      return next;
    };

    child.stdout.on("data", (chunk: Buffer) => {
      stdout = append(stdout, chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = append(stderr, chunk);
    });
    child.stdin.on("error", () => undefined);

    child.on("error", (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({
        code: null,
        signal: null,
        stdout,
        stderr: truncate(`${stderr}${error.message}\n`),
        killed: true,
      });
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ code, signal, stdout, stderr, killed });
    });

    if (options.stdin !== undefined) child.stdin.write(options.stdin);
    child.stdin.end();
  });
}

function childEnv(workspace: string, pythonDeps?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    HOME: workspace,
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    TMPDIR: workspace,
    TEMP: workspace,
    NODE_ENV: "sandbox",
    PYTHONDONTWRITEBYTECODE: "1",
    PIP_DISABLE_PIP_VERSION_CHECK: "1",
    NPM_CONFIG_CACHE: path.join(workspace, ".npm"),
    npm_config_update_notifier: "false",
  };

  if (pythonDeps) env.PYTHONPATH = pythonDeps;
  return env;
}

function section(result: ProcessResult): ExecSection {
  const stdout = truncate(result.stdout);
  const stderr = truncate(result.stderr);
  return {
    stdout,
    stderr,
    output: truncate([stdout, stderr].filter(Boolean).join("\n")),
    code: result.killed ? null : result.code,
    signal: result.killed ? "SIGKILL" : result.signal,
  };
}

function failure(status: number, message: string): ExecutionOutcome {
  return { status, body: { message: truncate(message, 480) } };
}

function normalizeStdin(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: "" };
  if (typeof raw !== "string") return { ok: false, error: "stdin must be a string." };
  if (raw.length > MAX_STDIN_CHARS) {
    return { ok: false, error: `stdin is limited to ${MAX_STDIN_CHARS} characters.` };
  }
  return { ok: true, value: raw };
}

export async function executeRequest(raw: ExecuteRequest): Promise<ExecutionOutcome> {
  const language = typeof raw.language === "string" ? raw.language.trim() : "";
  if (!language) return failure(400, "language is required.");

  const files = normalizeFiles(raw.files);
  if (!files.ok) return failure(400, files.error);

  const sourceFiles = files.value.filter((file) => !MANIFEST_FILES.has(file.name));
  if (sourceFiles.length === 0) return failure(400, "At least one source file is required.");

  const plan = buildExecution(sourceFiles, language, raw.args);
  if (!plan.ok) return failure(400, plan.error);

  const packages = resolvePackageRequest(
    raw.packages,
    files.value,
    ecosystemsForLanguage(language),
  );
  if (!packages.ok) return failure(422, packages.error);

  const stdin = normalizeStdin(raw.stdin);
  if (!stdin.ok) return failure(400, stdin.error);

  const workspace = await mkdtemp(path.join(os.tmpdir(), "codeshare-runner-"));

  try {
    for (const file of sourceFiles) {
      await writeFile(path.join(workspace, file.name), file.content, "utf8");
    }

    const npmManifest = renderManifest(packages.value, "npm");
    if (npmManifest) {
      await writeFile(path.join(workspace, npmManifest.name), npmManifest.content, "utf8");
    }

    const pipManifest = renderManifest(packages.value, "pip");
    if (pipManifest) {
      await writeFile(path.join(workspace, pipManifest.name), pipManifest.content, "utf8");
    }

    if (packages.value.npm.length > 0) {
      const install = await runProcess(
        "npm",
        [
          "install",
          "--omit=dev",
          "--no-audit",
          "--no-fund",
          "--ignore-scripts",
          "--no-package-lock",
        ],
        { cwd: workspace, env: childEnv(workspace), timeoutMs: INSTALL_TIMEOUT_MS },
      );
      if (install.code !== 0) {
        return failure(422, `npm install failed: ${tail(install.stderr || install.stdout)}`);
      }
    }

    const pythonDeps = packages.value.pip.length > 0 ? path.join(workspace, ".deps") : undefined;
    if (pythonDeps) {
      const install = await runProcess(
        "python3",
        [
          "-m",
          "pip",
          "install",
          "--disable-pip-version-check",
          "--no-input",
          "--no-cache-dir",
          "--target",
          pythonDeps,
          "-r",
          "requirements.txt",
        ],
        { cwd: workspace, env: childEnv(workspace), timeoutMs: INSTALL_TIMEOUT_MS },
      );
      if (install.code !== 0) {
        return failure(422, `pip install failed: ${tail(install.stderr || install.stdout)}`);
      }
    }

    const result = await runProcess(plan.value.command, plan.value.args, {
      cwd: workspace,
      env: childEnv(workspace, pythonDeps),
      timeoutMs: RUN_TIMEOUT_MS,
      stdin: stdin.value,
    });

    return { status: 200, body: { run: section(result) } };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}
