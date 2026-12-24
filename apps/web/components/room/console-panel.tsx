"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { withBasePath } from "@/lib/base-path";
import { IconPlay, IconTerminal, IconTrash } from "@/components/icons";
import {
  RUNNER_LANGUAGES,
  runnerLanguageFor,
  type PublicRunnerLanguage,
} from "@/lib/runtime-catalog";
import {
  PACKAGE_GROUPS,
  packageLabel,
  type PackageDefinition,
  type PackageGroup,
} from "@/lib/runtime-packages";

interface Props {
  roomSlug: string;
  language: string;
  selection: string;
  token: string | null;
  getCode: () => string;
}

interface RunResponse {
  ok: boolean;
  stdout?: string;
  stderr?: string;
  output?: string;
  exitCode?: number | null;
  signal?: string | null;
  compileOutput?: string;
  language?: string;
  version?: string;
  note?: string;
  packages?: string[];
  runner?: string;
  error?: string;
}

interface Result extends RunResponse {
  elapsedMs: number;
}

interface CatalogResponse {
  ok?: boolean;
  languages?: PublicRunnerLanguage[];
  packages?: PackageGroup[];
}

type Source = "document" | "selection";

const MAX_PACKAGES = 12;

export function ConsolePanel({ roomSlug, language, selection, token, getCode }: Props) {
  const [source, setSource] = useState<Source>("document");
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<PublicRunnerLanguage[] | null>(null);
  const [packageCatalog, setPackageCatalog] = useState<PackageGroup[] | null>(null);
  const [runLanguage, setRunLanguage] = useState(
    () => runnerLanguageFor(language)?.id ?? "javascript",
  );
  const [selectedPackages, setSelectedPackages] = useState<string[]>([]);

  const fallbackLanguages = useMemo<PublicRunnerLanguage[]>(
    () => RUNNER_LANGUAGES.map((entry) => ({ ...entry, available: null, version: null })),
    [],
  );

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const response = await fetch(withBasePath("/api/runtimes"), {
          headers: { accept: "application/json" },
        });
        if (!response.ok) return;

        const data = (await response.json()) as CatalogResponse;
        if (!active || !data.ok) return;

        if (Array.isArray(data.languages)) setCatalog(data.languages);
        if (Array.isArray(data.packages)) setPackageCatalog(data.packages);
      } catch {
        return;
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setRunLanguage(runnerLanguageFor(language)?.id ?? "javascript");
    setSelectedPackages([]);
    setResult(null);
    setError(null);
  }, [language]);

  const languages = useMemo(() => {
    if (!catalog) return fallbackLanguages;
    const available = catalog.filter((entry) => entry.available !== false);
    return available.length > 0 ? available : fallbackLanguages;
  }, [catalog, fallbackLanguages]);

  useEffect(() => {
    if (languages.length === 0) return;
    if (!languages.some((entry) => entry.id === runLanguage)) {
      setRunLanguage(languages[0]?.id ?? "javascript");
      setSelectedPackages([]);
    }
  }, [languages, runLanguage]);

  const runnerLanguage = useMemo(() => runnerLanguageFor(runLanguage), [runLanguage]);
  const hasSelection = selection.trim().length > 0;

  const packageOptions = useMemo<PackageDefinition[]>(() => {
    const groups = packageCatalog ?? PACKAGE_GROUPS;
    const seen = new Set<string>();
    const options: PackageDefinition[] = [];

    for (const groupId of runnerLanguage?.packageGroupIds ?? []) {
      const group = groups.find((item) => item.id === groupId);
      for (const pkg of group?.packages ?? []) {
        if (seen.has(pkg.id)) continue;
        seen.add(pkg.id);
        options.push(pkg);
      }
    }

    return options;
  }, [packageCatalog, runnerLanguage]);

  useEffect(() => {
    const allowed = new Set(packageOptions.map((pkg) => pkg.id));
    setSelectedPackages((current) => current.filter((id) => allowed.has(id)));
  }, [packageOptions]);

  const availableVersion = catalog?.find((entry) => entry.id === runLanguage)?.version ?? null;

  const run = useCallback(async () => {
    if (!token || running || !runnerLanguage) return;

    const code = source === "selection" && hasSelection ? selection : getCode();
    if (!code.trim()) {
      setError("There is nothing to run yet");
      return;
    }

    setRunning(true);
    setError(null);
    setResult(null);
    const started = performance.now();

    try {
      const response = await fetch(withBasePath("/api/run"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          roomId: roomSlug,
          language: runLanguage,
          code,
          stdin,
          packages: selectedPackages,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as RunResponse;

      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? `The code runner failed (${response.status})`);
      }

      setResult({ ...data, elapsedMs: Math.round(performance.now() - started) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The code runner failed");
    } finally {
      setRunning(false);
    }
  }, [
    getCode,
    hasSelection,
    roomSlug,
    runLanguage,
    runnerLanguage,
    running,
    selection,
    selectedPackages,
    source,
    stdin,
    token,
  ]);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      void run();
    }
  }

  function togglePackage(id: string) {
    setSelectedPackages((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
    setResult(null);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <IconTerminal width={15} height={15} className="text-accent" />
            Console
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-muted">
            {runnerLanguage?.label}
            {availableVersion ? ` · v${availableVersion}` : " · version resolved on run"}
          </p>
        </div>

        <button
          type="button"
          className="icon-btn size-8"
          onClick={() => {
            setResult(null);
            setError(null);
          }}
          title="Clear output"
          aria-label="Clear output"
          disabled={!result && !error}
        >
          <IconTrash width={14} height={14} />
        </button>
      </div>

      <label className="flex flex-col gap-1 text-[11px] text-muted">
        Run as
        <select
          value={runLanguage}
          onChange={(event) => {
            setRunLanguage(event.target.value);
            setSelectedPackages([]);
            setResult(null);
            setError(null);
          }}
          className="input text-[12px]"
        >
          {languages.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
              {entry.version ? ` · ${entry.version}` : ""}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-1 text-[11px] text-muted">
        <div className="flex items-center justify-between gap-2">
          <span>
            Allowlisted packages
            {selectedPackages.length > 0 ? ` (${selectedPackages.length}/${MAX_PACKAGES})` : ""}
          </span>
          {selectedPackages.length > 0 ? (
            <button
              type="button"
              className="text-[10.5px] text-accent hover:underline"
              onClick={() => setSelectedPackages([])}
            >
              Clear
            </button>
          ) : null}
        </div>

        <div className="max-h-24 overflow-auto rounded-lg border border-line bg-panel p-2">
          {packageOptions.length === 0 ? (
            <p className="text-[11px] text-muted">No allowlisted packages for this language.</p>
          ) : (
            <div className="flex flex-wrap gap-1">
              {packageOptions.map((pkg) => {
                const checked = selectedPackages.includes(pkg.id);
                const disabled = !checked && selectedPackages.length >= MAX_PACKAGES;

                return (
                  <label
                    key={pkg.id}
                    data-selected={checked}
                    className="cursor-pointer rounded border border-line bg-panel2/40 px-1.5 py-1 transition data-[selected=true]:border-accent/60 data-[selected=true]:bg-accent/10 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => togglePackage(pkg.id)}
                    />
                    {pkg.label}
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-[10px] leading-relaxed text-muted">
          Packages come from the CodEX backend allowlist. A configured self-hosted runner installs
          pinned versions; fallback runners may only preinstall a subset.
        </p>
      </div>

      <div className="flex items-center gap-1 rounded-lg border border-line bg-panel p-1 text-[11px]">
        <button
          type="button"
          onClick={() => setSource("document")}
          className="flex-1 rounded-md px-2 py-1 transition data-[active=true]:bg-panel2 data-[active=true]:text-fg"
          data-active={source === "document"}
        >
          Whole file
        </button>
        <button
          type="button"
          onClick={() => setSource("selection")}
          disabled={!hasSelection}
          className="flex-1 rounded-md px-2 py-1 transition disabled:cursor-not-allowed disabled:opacity-40 data-[active=true]:bg-panel2 data-[active=true]:text-fg"
          data-active={source === "selection"}
        >
          Selection
        </button>
      </div>

      <label className="flex flex-col gap-1 text-[11px] text-muted">
        Program input (stdin)
        <textarea
          value={stdin}
          onChange={(event) => setStdin(event.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          spellCheck={false}
          placeholder="Values the program reads with scanf/input()…"
          className="input resize-y font-mono text-[12px] leading-relaxed"
        />
      </label>

      <button
        type="button"
        className="btn btn-primary gap-1.5"
        onClick={() => void run()}
        disabled={running || !token}
        title="Run (Ctrl+Enter)"
      >
        <IconPlay width={13} height={13} />
        {running ? "Running…" : "Run code"}
      </button>

      {!token ? <p className="text-xs text-muted">Waiting for the room connection…</p> : null}

      {error ? (
        <div className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-xs leading-relaxed text-danger">
          {error}
        </div>
      ) : null}

      {result ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
            <span
              className={
                result.exitCode === 0
                  ? "inline-flex items-center gap-1 text-success"
                  : "inline-flex items-center gap-1 text-danger"
              }
            >
              <span
                className={`size-1.5 rounded-full ${result.exitCode === 0 ? "bg-success" : "bg-danger"}`}
              />
              {result.exitCode === 0 ? "Exited cleanly" : `Exit ${result.exitCode ?? "?"}`}
            </span>
            {result.signal ? <span>signal {result.signal}</span> : null}
            <span>·</span>
            <span>
              {result.language}
              {result.version ? ` ${result.version}` : ""}
            </span>
            {result.runner ? (
              <span>
                · {result.runner === "self-hosted" ? "self-hosted runner" : "Piston runner"}
              </span>
            ) : null}
            {result.packages && result.packages.length > 0 ? (
              <span>
                packages: {result.packages.map((id) => packageLabel(id) ?? id).join(", ")}
              </span>
            ) : null}
            <span>·</span>
            <span>{result.elapsedMs} ms</span>
          </div>

          {result.note ? (
            <p className="rounded-lg border border-line bg-panel2/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted">
              {result.note}
            </p>
          ) : null}

          {result.compileOutput ? (
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-wide text-muted">Compiler</p>
              <pre className="max-h-40 overflow-auto rounded-lg border border-warning/30 bg-warning/5 p-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-warning">
                {result.compileOutput}
              </pre>
            </div>
          ) : null}

          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wide text-muted">Output</p>
            <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words">
              {result.stdout?.trim() ? result.stdout : "(no stdout)"}
            </pre>
          </div>

          {result.stderr?.trim() ? (
            <div>
              <p className="mb-1 text-[10px] uppercase tracking-wide text-muted">stderr</p>
              <pre className="max-h-40 overflow-auto rounded-lg border border-danger/30 bg-danger/5 p-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-danger">
                {result.stderr}
              </pre>
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="mt-auto border-t border-line pt-3 text-[10.5px] leading-relaxed text-muted">
        Code runs in a disposable workspace. A configured CodEX runner installs allowlisted npm and
        pip packages; other languages use the fallback runner. Output is only shown to you.
      </p>
    </div>
  );
}
