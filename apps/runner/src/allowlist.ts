import type { RunnerFile } from "./types.js";

export type Ecosystem = "npm" | "pip";

export interface SelectedPackage {
  id: string;
  name: string;
  version: string;
  ecosystem: Ecosystem;
}

export interface PackageSelection {
  npm: SelectedPackage[];
  pip: SelectedPackage[];
  ids: string[];
}

export type PackageResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const NPM_PACKAGES: Readonly<Record<string, string>> = Object.freeze({
  axios: "1.7.7",
  chalk: "5.3.0",
  commander: "12.1.0",
  dayjs: "1.11.13",
  express: "4.21.0",
  lodash: "4.17.21",
  nanoid: "5.0.7",
  zod: "3.23.8",
});

export const PIP_PACKAGES: Readonly<Record<string, string>> = Object.freeze({
  beautifulsoup4: "4.12.3",
  fastapi: "0.115.0",
  flask: "3.0.3",
  numpy: "2.1.1",
  pandas: "2.2.3",
  pytest: "8.3.3",
  requests: "2.32.3",
  scipy: "1.14.1",
});

export const MANIFEST_FILES: ReadonlySet<string> = new Set([
  "package.json",
  "package-lock.json",
  "requirements.txt",
  "pom.xml",
  "Cargo.toml",
  "go.mod",
  "Gemfile",
  "composer.json",
  "packages.config",
  "codeshare-run.cabal",
  "pubspec.yaml",
  "mix.exs",
  "codeshare-run.opam",
  "codeshare-run.rockspec",
  "shard.yml",
  "codeshare.nimble",
  "Package.resolved",
  "requirements.psd1",
  "DESCRIPTION",
  "cpanfile",
]);

const SELECTABLE_MANIFESTS = new Set(["package.json", "requirements.txt"]);

const PACKAGE_INDEX = new Map<string, SelectedPackage>();

for (const [name, version] of Object.entries(NPM_PACKAGES)) {
  PACKAGE_INDEX.set(`npm:${name}`, { id: `npm:${name}`, name, version, ecosystem: "npm" });
}

for (const [name, version] of Object.entries(PIP_PACKAGES)) {
  PACKAGE_INDEX.set(`pip:${name}`, { id: `pip:${name}`, name, version, ecosystem: "pip" });
}

export function ecosystemsForLanguage(language: string): Ecosystem[] {
  const normalized = language.trim().toLowerCase();

  if (
    ["javascript", "js", "jsx", "node", "nodejs", "mjs", "cjs", "typescript", "ts", "tsx"].includes(
      normalized,
    )
  ) {
    return ["npm"];
  }

  if (["python", "python3", "py", "py3"].includes(normalized)) return ["pip"];

  return [];
}

export function selectPackages(
  raw: unknown,
  allowed: Ecosystem[],
): PackageResult<PackageSelection> {
  const empty: PackageSelection = { npm: [], pip: [], ids: [] };
  if (raw === undefined || raw === null) return { ok: true, value: empty };
  if (!Array.isArray(raw)) return { ok: false, error: "packages must be an array." };
  if (raw.length > 12) return { ok: false, error: "Select at most 12 packages per run." };

  const seen = new Set<string>();
  const selection: PackageSelection = { npm: [], pip: [], ids: [] };

  for (const item of raw) {
    if (typeof item !== "string" || !item.trim()) {
      return { ok: false, error: "Package ids must be non-empty strings." };
    }

    const id = item.trim();
    if (seen.has(id)) return { ok: false, error: `Package ${id} was selected more than once.` };
    seen.add(id);

    const pkg = PACKAGE_INDEX.get(id);
    if (!pkg) return { ok: false, error: `Package ${id} is not in the CodEX backend allowlist.` };
    if (!allowed.includes(pkg.ecosystem)) {
      return { ok: false, error: `Package ${id} is not available for this language.` };
    }

    selection[pkg.ecosystem].push(pkg);
    selection.ids.push(pkg.id);
  }

  selection.npm.sort((a, b) => a.name.localeCompare(b.name));
  selection.pip.sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, value: selection };
}

function parsePackageJson(content: string): PackageResult<string[]> {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return { ok: false, error: "package.json is not valid JSON." };
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "package.json must be an object." };
  }

  const manifest = data as Record<string, unknown>;
  const supported = new Set(["name", "private", "dependencies"]);
  if (Object.keys(manifest).some((key) => !supported.has(key))) {
    return { ok: false, error: "package.json contains unsupported fields." };
  }
  if (manifest.name !== "codeshare-run" || manifest.private !== true) {
    return { ok: false, error: "package.json must be the private codeshare-run manifest." };
  }

  const dependencies = manifest.dependencies;
  if (!dependencies || typeof dependencies !== "object" || Array.isArray(dependencies)) {
    return { ok: false, error: "package.json dependencies must be an object." };
  }

  const entries = Object.entries(dependencies as Record<string, unknown>);
  if (entries.length > 12) return { ok: false, error: "Select at most 12 packages per run." };

  const ids: string[] = [];
  for (const [name, version] of entries) {
    const expected = NPM_PACKAGES[name];
    if (!expected || version !== expected) {
      return { ok: false, error: `package.json pins ${name} to an unapproved version.` };
    }
    ids.push(`npm:${name}`);
  }

  return { ok: true, value: ids };
}

function parseRequirements(content: string): PackageResult<string[]> {
  const ids: string[] = [];

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("#")) {
      return { ok: false, error: "requirements.txt does not allow comments." };
    }

    const match = /^([A-Za-z0-9_.-]+)==([A-Za-z0-9_.+!-]+)$/.exec(trimmed);
    if (!match) return { ok: false, error: `Unsupported requirements.txt entry: ${trimmed}` };

    const [, name, version] = match;
    if (!name || !version) return { ok: false, error: "requirements.txt entry was malformed." };

    const expected = PIP_PACKAGES[name];
    if (!expected || expected !== version) {
      return { ok: false, error: `requirements.txt pins ${name} to an unapproved version.` };
    }

    ids.push(`pip:${name}`);
  }

  if (ids.length > 12) return { ok: false, error: "Select at most 12 packages per run." };
  return { ok: true, value: ids };
}

export function packagesFromManifest(files: RunnerFile[]): PackageResult<string[]> {
  const ids: string[] = [];

  for (const file of files) {
    if (!MANIFEST_FILES.has(file.name)) continue;
    if (!SELECTABLE_MANIFESTS.has(file.name)) {
      return {
        ok: false,
        error: `This runner only installs npm and pip packages, not ${file.name}.`,
      };
    }

    const parsed =
      file.name === "package.json"
        ? parsePackageJson(file.content)
        : parseRequirements(file.content);
    if (!parsed.ok) return parsed;
    ids.push(...parsed.value);
  }

  return { ok: true, value: ids };
}

export function resolvePackageRequest(
  rawPackages: unknown,
  files: RunnerFile[],
  allowed: Ecosystem[],
): PackageResult<PackageSelection> {
  const manifest = packagesFromManifest(files);
  if (!manifest.ok) return manifest;

  const fromManifest = selectPackages(manifest.value, allowed);
  if (!fromManifest.ok) return fromManifest;

  if (rawPackages === undefined || rawPackages === null) return fromManifest;

  const fromRequest = selectPackages(rawPackages, allowed);
  if (!fromRequest.ok) return fromRequest;

  if (manifest.value.length > 0) {
    const left = [...fromManifest.value.ids].sort().join("|");
    const right = [...fromRequest.value.ids].sort().join("|");
    if (left !== right) {
      return { ok: false, error: "Package selection does not match the prepared manifests." };
    }
  }

  return fromRequest;
}

export function renderManifest(
  selection: PackageSelection,
  ecosystem: Ecosystem,
): RunnerFile | null {
  if (ecosystem === "npm") {
    if (selection.npm.length === 0) return null;
    const dependencies = Object.fromEntries(selection.npm.map((pkg) => [pkg.name, pkg.version]));
    const content = {
      name: "codeshare-run",
      private: true,
      dependencies,
    };
    return {
      name: "package.json",
      content: `${JSON.stringify(content, null, 2)}\n`,
    };
  }

  if (selection.pip.length === 0) return null;
  return {
    name: "requirements.txt",
    content: `${selection.pip.map((pkg) => `${pkg.name}==${pkg.version}`).join("\n")}\n`,
  };
}
