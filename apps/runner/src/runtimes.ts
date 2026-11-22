import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { RuntimeInfo } from "./types.js";

const execFileAsync = promisify(execFile);
const CACHE_MS = 600_000;

let cached: RuntimeInfo[] | null = null;
let expiresAt = 0;

async function commandVersion(
  command: string,
  args: string[],
  pattern: RegExp,
): Promise<string | null> {
  try {
    const result = await execFileAsync(command, args, {
      timeout: 2_000,
      windowsHide: true,
    });
    const text = `${result.stdout}\n${result.stderr}`;
    return pattern.exec(text)?.[1] ?? null;
  } catch {
    return null;
  }
}

export async function detectRuntimes(): Promise<RuntimeInfo[]> {
  const runtimes: RuntimeInfo[] = [
    {
      language: "javascript",
      version: process.versions.node,
      aliases: ["js", "jsx", "node", "nodejs", "mjs", "cjs"],
      runtime: "node",
    },
    {
      language: "typescript",
      version: process.versions.node,
      aliases: ["ts", "tsx", "node-ts"],
      runtime: "node",
    },
  ];

  const python = await commandVersion("python3", ["--version"], /Python\s+(\d+\.\d+\.\d+)/);
  if (python) {
    runtimes.push({
      language: "python",
      version: python,
      aliases: ["py", "py3", "python3"],
      runtime: "python3",
    });
  }

  const bash = await commandVersion("bash", ["--version"], /version\s+(\d+\.\d+\.\d+)/);
  if (bash) {
    runtimes.push({
      language: "bash",
      version: bash,
      aliases: ["sh", "shell"],
      runtime: "bash",
    });
  }

  return runtimes;
}

export async function loadRuntimes(): Promise<RuntimeInfo[]> {
  if (cached && expiresAt > Date.now()) return cached;
  const detected = await detectRuntimes();
  cached = detected;
  expiresAt = Date.now() + CACHE_MS;
  return detected;
}
