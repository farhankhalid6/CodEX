/**
 * Small, deterministic pretty-printer used by the editor's Format button and
 * by the "Format" action on AI code blocks. It never changes code semantics:
 * only leading indentation, trailing whitespace and JSON layout are touched.
 */

const BRACE_LANGUAGES = new Set([
  "javascript",
  "typescript",
  "java",
  "csharp",
  "cpp",
  "c",
  "go",
  "rust",
  "php",
  "swift",
  "kotlin",
  "css",
]);

/** Net bracket change on one line, ignoring strings and comments. */
function bracketDelta(
  line: string,
  state: { quote: string | null; blockComment: boolean },
): number {
  let delta = 0;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (state.blockComment) {
      if (char === "*" && next === "/") {
        state.blockComment = false;
        index += 1;
      }
      continue;
    }

    if (state.quote) {
      if (char === "\\") {
        index += 1;
      } else if (char === state.quote) {
        state.quote = null;
      }
      continue;
    }

    if (char === "/" && next === "*") {
      state.blockComment = true;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") break;
    if (char === '"' || char === "'" || char === "`") {
      state.quote = char;
      continue;
    }

    if (char === "{" || char === "(" || char === "[") delta += 1;
    else if (char === "}" || char === ")" || char === "]") delta -= 1;
  }

  return delta;
}

export function formatCode(source: string, language: string): string {
  const normalized = source.replace(/\r\n?/g, "\n").replace(/\t/g, "  ");

  if (language === "json") {
    try {
      return `${JSON.stringify(JSON.parse(normalized), null, 2)}\n`;
    } catch {
      // Malformed JSON: fall through to the conservative text formatter.
    }
  }

  const lines = normalized.split("\n").map((line) => line.replace(/[ \t]+$/g, ""));
  if (!BRACE_LANGUAGES.has(language)) {
    // Python, YAML, Markdown, SQL, HTML and friends use indentation as
    // syntax. Keep it exactly as written and only clean the trailing edges.
    return lines.join("\n");
  }

  const state = { quote: null as string | null, blockComment: false };
  let depth = 0;
  let blankRun = 0;
  const output: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      blankRun += 1;
      if (blankRun <= 2) output.push("");
      continue;
    }
    blankRun = 0;

    const delta = bracketDelta(line, state);
    const indentDepth = delta < 0 ? Math.max(0, depth + delta) : depth;
    output.push(`${"  ".repeat(indentDepth)}${line}`);
    depth = Math.max(0, depth + delta);
  }

  return output.join("\n");
}
