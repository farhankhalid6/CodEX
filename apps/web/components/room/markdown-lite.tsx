"use client";

import { useMemo, useState, type ReactNode } from "react";
import { IconCheck, IconCopy } from "@/components/icons";
import { formatCode } from "@/lib/format-code";

type Block =
  | { kind: "paragraph"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "code"; language: string; code: string };

function parse(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let code: { language: string; lines: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
      paragraph = [];
    }
  };

  const flushList = () => {
    if (list && list.items.length > 0) {
      blocks.push({ kind: "list", ordered: list.ordered, items: list.items });
    }
    list = null;
  };

  const flushCode = () => {
    if (code) {
      blocks.push({
        kind: "code",
        language: code.language,
        code: dedent(code.lines.join("\n")),
      });
      code = null;
    }
  };

  for (const line of lines) {
    if (code) {
      if (/^\s*(```|~~~)/.test(line)) {
        flushCode();
      } else {
        // Keep every byte of leading whitespace: indentation is the point.
        code.lines.push(line);
      }
      continue;
    }

    const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
    if (fence) {
      flushParagraph();
      flushList();
      code = { language: fence[2] ?? "", lines: [] };
      continue;
    }

    // Some models emit indented code instead of fenced blocks. Treat a run of
    // lines indented by four spaces as code rather than flattening it.
    if (/^( {4}|\t)\S/.test(line)) {
      flushParagraph();
      flushList();
      code = { language: "", lines: [line.replace(/^( {4}|\t)/, "")] };
      continue;
    }

    if (!line.trim()) {
      flushCode();
      flushParagraph();
      flushList();
      continue;
    }

    const heading = /^\s*#{1,4}\s+(.*)$/.exec(line);
    if (heading) {
      flushCode();
      flushParagraph();
      flushList();
      blocks.push({ kind: "heading", text: heading[1] ?? "" });
      continue;
    }

    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);

    if (bullet || ordered) {
      flushCode();
      flushParagraph();
      const isOrdered = Boolean(ordered);
      if (!list || list.ordered !== isOrdered) {
        flushList();
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push((bullet?.[1] ?? ordered?.[1] ?? "").trim());
      continue;
    }

    flushCode();
    flushList();
    paragraph.push(line.trim());
  }

  flushCode();
  flushParagraph();
  flushList();

  return blocks;
}

function dedent(value: string): string {
  const lines = value.split("\n");
  while (lines.length > 0 && lines[0]?.trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]?.trim() === "") lines.pop();

  const indents = lines
    .filter((line) => line.trim())
    .map((line) => /^ */.exec(line)?.[0].length ?? 0);
  const common = indents.length > 0 ? Math.min(...indents) : 0;

  return lines.map((line) => line.slice(common)).join("\n");
}

function inline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={`${match.index}-b`} className="font-semibold text-fg">
          {token.slice(2, -2)}
        </strong>,
      );
    } else {
      nodes.push(
        <code
          key={`${match.index}-c`}
          className="rounded bg-panel2 px-1 py-0.5 font-mono text-[0.85em] text-fg"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [text, setText] = useState(code);
  const [formatted, setFormatted] = useState(false);
  const [copied, setCopied] = useState(false);

  function toggleFormat() {
    if (formatted) {
      setText(code);
      setFormatted(false);
      return;
    }
    setText(formatCode(code, language));
    setFormatted(true);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked; the block is still selectable.
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-bg">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-panel2/60 px-3 py-1.5">
        <span className="font-mono text-[10px] tracking-wide text-muted uppercase">
          {language || "code"}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleFormat}
            className="rounded-md px-2 py-1 text-[11px] text-muted transition hover:bg-panel hover:text-fg"
            title={formatted ? "Show original" : "Pretty print this block"}
          >
            {formatted ? "Original" : "Format"}
          </button>
          <button
            type="button"
            onClick={() => void copy()}
            className="icon-btn size-6"
            title={copied ? "Copied" : "Copy code"}
            aria-label={copied ? "Copied" : "Copy code"}
          >
            {copied ? <IconCheck width={12} height={12} /> : <IconCopy width={12} height={12} />}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed whitespace-pre">
        <code>{text}</code>
      </pre>
    </div>
  );
}

export function MarkdownLite({ text }: { text: string }) {
  const blocks = useMemo(() => parse(text), [text]);

  return (
    <div className="space-y-3 text-[13.5px] leading-relaxed text-fg/90">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          return (
            <h3 key={index} className="pt-1 text-sm font-semibold text-fg">
              {inline(block.text)}
            </h3>
          );
        }

        if (block.kind === "list") {
          const Tag = block.ordered ? "ol" : "ul";
          return (
            <Tag
              key={index}
              className={`space-y-1.5 pl-4 ${block.ordered ? "list-decimal" : "list-disc"}`}
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex} className="marker:text-muted">
                  {inline(item)}
                </li>
              ))}
            </Tag>
          );
        }

        if (block.kind === "code") {
          return (
            <CodeBlock
              key={`${index}-${block.code.length}`}
              code={block.code}
              language={block.language}
            />
          );
        }

        return <p key={index}>{inline(block.text)}</p>;
      })}
    </div>
  );
}
