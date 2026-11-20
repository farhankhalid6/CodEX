"use client";

import { useEffect, useRef, useState } from "react";
import type * as Monaco from "monaco-editor";

type MonacoModule = typeof import("monaco-editor");
type Editor = Monaco.editor.IStandaloneCodeEditor;

interface Props {
  language: string;
  readOnly: boolean;
  onReady: (editor: Editor) => void;
  onSelectionChange: (text: string) => void;
}

function defineThemes(monaco: MonacoModule): void {
  monaco.editor.defineTheme("codeshare-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "comment", foreground: "6f7280", fontStyle: "italic" },
      { token: "keyword", foreground: "7ab8ff" },
      { token: "string", foreground: "8fd694" },
      { token: "number", foreground: "ffc46b" },
    ],
    colors: {
      "editor.background": "#0b0b0f",
      "editor.foreground": "#e8e8ee",
      "editorLineNumber.foreground": "#4a4a55",
      "editorLineNumber.activeForeground": "#9a9aa4",
      "editor.lineHighlightBackground": "#14141b",
      "editor.selectionBackground": "#264f78",
      "editor.inactiveSelectionBackground": "#1d3550",
      "editorCursor.foreground": "#6ea8fe",
      "editorIndentGuide.background1": "#1c1c24",
      "editorWidget.background": "#14141a",
      "editorWidget.border": "#2a2a34",
      "editorSuggestWidget.background": "#14141a",
      "editorSuggestWidget.border": "#2a2a34",
      "editorHoverWidget.background": "#14141a",
      "editorHoverWidget.border": "#2a2a34",
      "scrollbarSlider.background": "#ffffff14",
      "scrollbarSlider.hoverBackground": "#ffffff24",
      "minimap.background": "#0b0b0f",
    },
  });

  monaco.editor.defineTheme("codeshare-light", {
    base: "vs",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#ffffff",
      "editor.lineHighlightBackground": "#f5f5f9",
      "editorLineNumber.foreground": "#a0a0aa",
      "editorCursor.foreground": "#0066d6",
      "editorWidget.background": "#ffffff",
      "editorWidget.border": "#e2e2ea",
    },
  });
}

export function CodeEditor({ language, readOnly, onReady, onSelectionChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const monacoRef = useRef<MonacoModule | null>(null);
  const readyRef = useRef(onReady);
  const selectionRef = useRef(onSelectionChange);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  readyRef.current = onReady;
  selectionRef.current = onSelectionChange;

  useEffect(() => {
    let disposed = false;

    (async () => {
      try {
        const monaco = await import("monaco-editor");
        const { configureMonacoEnvironment } = await import("./monaco-env");
        configureMonacoEnvironment();
        defineThemes(monaco);

        if (disposed || !containerRef.current) return;

        const editor = monaco.editor.create(containerRef.current, {
          value: "",
          language: "plaintext",
          theme: document.documentElement.classList.contains("light")
            ? "codeshare-light"
            : "codeshare-dark",
          automaticLayout: true,
          fontFamily: "JetBrains Mono, SFMono-Regular, Menlo, Consolas, monospace",
          fontLigatures: false,
          fontSize: 14,
          lineHeight: 22,
          minimap: { enabled: window.innerWidth > 1100 },
          scrollBeyondLastLine: false,
          padding: { top: 18, bottom: 18 },
          smoothScrolling: true,
          cursorBlinking: "smooth",
          cursorSmoothCaretAnimation: "on",
          renderLineHighlight: "all",
          wordWrap: "off",
          tabSize: 2,
          fixedOverflowWidgets: true,
          contextmenu: true,
          quickSuggestions: { other: true, comments: false, strings: false },
        });

        editorRef.current = editor;
        monacoRef.current = monaco;

        editor.onDidChangeCursorSelection(() => {
          const model = editor.getModel();
          const selection = editor.getSelection();
          if (!model || !selection || selection.isEmpty()) {
            selectionRef.current("");
            return;
          }
          selectionRef.current(model.getValueInRange(selection).slice(0, 8000));
        });

        setLoading(false);
        readyRef.current(editor);
      } catch (error) {
        console.error("[editor] failed to initialise Monaco", error);
        if (!disposed) {
          setLoading(false);
          setFailed(true);
        }
      }
    })();

    return () => {
      disposed = true;
      editorRef.current?.dispose();
      editorRef.current = null;
      monacoRef.current = null;
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (model && model.getLanguageId() !== language) {
      monaco.editor.setModelLanguage(model, language);
    }
  }, [language]);

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly, domReadOnly: readOnly });
  }, [readOnly]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      const monaco = monacoRef.current;
      if (!monaco) return;
      monaco.editor.setTheme(
        document.documentElement.classList.contains("light") ? "codeshare-light" : "codeshare-dark",
      );
    });

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    return () => observer.disconnect();
  }, []);

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" />

      {loading ? (
        <div className="absolute inset-0 grid place-items-center bg-bg text-sm text-muted">
          <div className="flex items-center gap-2">
            <span className="size-2 animate-pulse rounded-full bg-accent" />
            Loading editor…
          </div>
        </div>
      ) : null}

      {failed ? (
        <div className="absolute inset-0 grid place-items-center bg-bg px-6 text-center">
          <div>
            <p className="text-sm font-medium">The editor could not load.</p>
            <p className="mt-1 text-sm text-muted">
              Check the browser console, then reload the page.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
