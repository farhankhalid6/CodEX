import type { Language } from "@codex/shared";
import { IconFileCode } from "@/components/icons";
import { LANGUAGE_PREVIEWS } from "@/lib/home-previews";

interface Props {
  language: Language;
}

export function LiveCodePreview({ language }: Props) {
  const preview = LANGUAGE_PREVIEWS[language];

  return (
    <div className="overflow-hidden rounded-xl border border-studio-outline-variant bg-studio-surface-lowest">
      <div className="flex items-center justify-between gap-3 border-b border-studio-outline-variant bg-studio-surface-low px-4 py-2.5">
        <div className="flex items-center gap-2">
          <IconFileCode width={16} height={16} className="text-studio-primary" />
          <span className="font-studio-mono text-xs text-studio-fg">{preview.file}</span>
        </div>
        <span className="rounded bg-studio-primary-container px-2 py-0.5 font-studio-mono text-[11px] text-studio-on-primary-container">
          live preview
        </span>
      </div>

      <div className="flex flex-col gap-1 p-4 font-studio-mono text-xs leading-relaxed">
        {preview.lines.map((line, index) => (
          <div key={index} className="flex items-center gap-4">
            <span className="w-5 shrink-0 text-right text-studio-outline tabular-nums select-none">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span className="whitespace-pre text-studio-fg">{line}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
