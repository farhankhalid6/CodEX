"use client";

import { useCallback, useMemo, useState, type KeyboardEvent } from "react";
import { IconPlay, IconTerminal, IconTrash } from "@/components/icons";
import { isRunnable, runtimeFor } from "@/lib/run-code";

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
  error?: string;
}

interface Result extends RunResponse {
  elapsedMs: number;
}

type Source = "document" | "selection";

export function ConsolePanel({ roomSlug, language, selection, token, getCode }: Props) {
  const [source, setSource] = useState<Source>("document");
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runtime = useMemo(() => runtimeFor(language), [language]);
  const runnable = isRunnable(language);
  const hasSelection = selection.trim().length > 0;

  const run = useCallback(async () => {
    if (!token || running || !runnable) return;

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
      const response = await fetch("/api/run", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ roomId: roomSlug, language, code, stdin }),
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
    language,
    roomSlug,
    runnable,
    running,
    selection,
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

  if (!runnable) {
    return (
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <IconTerminal width={15} height={15} className="text-accent" />
            Console
          </h2>
          <p className="mt-0.5 text-[11px] text-muted">Run the room&apos;s code</p>
        </div>

        <div className="rounded-xl border border-dashed border-line px-3 py-5 text-center">
          <p className="text-sm font-medium">Not runnable in the browser</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            The console supports C, C++, Python, Java, C#, Go, Rust, PHP, Ruby, Swift, JavaScript,
            TypeScript and Bash. Switch the room language to run this file.
          </p>
        </div>
      </div>
    );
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
            {runtime?.label} {runtime?.version}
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
        Code runs in a disposable sandbox on wandbox.org. Nothing is installed in this room, and the
        output is only shown to you.
      </p>
    </div>
  );
}
