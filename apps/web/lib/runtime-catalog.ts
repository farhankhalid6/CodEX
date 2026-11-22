export interface RunnerLanguage {
  id: string;
  label: string;
  pistonLanguage: string;
  extension: string;
  aliases: string[];
  packageGroupIds?: string[];
  compileFlag?: string;
  preferredPistonRuntime?: string;
}

export interface PistonRuntimeInfo {
  language: string;
  version: string;
  aliases: string[];
  runtime?: string;
}

export interface PublicRunnerLanguage extends RunnerLanguage {
  available: boolean | null;
  version: string | null;
}

export const RUNNER_LANGUAGES: RunnerLanguage[] = [
  {
    id: "javascript",
    label: "JavaScript (Node.js)",
    pistonLanguage: "javascript",
    extension: "js",
    aliases: ["js", "jsx", "node", "nodejs", "mjs", "cjs"],
    packageGroupIds: ["npm"],
    preferredPistonRuntime: "node",
  },
  {
    id: "typescript",
    label: "TypeScript",
    pistonLanguage: "typescript",
    extension: "ts",
    aliases: ["ts", "tsx", "node-ts"],
    packageGroupIds: ["npm"],
    preferredPistonRuntime: "node",
  },
  {
    id: "python",
    label: "Python",
    pistonLanguage: "python",
    extension: "py",
    aliases: ["py", "py3", "python3"],
    packageGroupIds: ["pip"],
  },
  {
    id: "java",
    label: "Java",
    pistonLanguage: "java",
    extension: "java",
    aliases: ["javac"],
    packageGroupIds: ["maven"],
  },
  {
    id: "c",
    label: "C",
    pistonLanguage: "c",
    extension: "c",
    aliases: ["gcc", "ansi-c"],
    compileFlag: "-std=c11",
  },
  {
    id: "cpp",
    label: "C++",
    pistonLanguage: "c++",
    extension: "cpp",
    aliases: ["cplus", "cplusplus", "cpp", "cc", "cxx", "g++"],
    compileFlag: "-std=c++17",
  },
  {
    id: "csharp",
    label: "C#",
    pistonLanguage: "csharp",
    extension: "cs",
    aliases: ["cs", "c#", "csharp.net", "dotnet-csharp"],
    packageGroupIds: ["nuget"],
  },
  {
    id: "go",
    label: "Go",
    pistonLanguage: "go",
    extension: "go",
    aliases: ["golang"],
    packageGroupIds: ["gomod"],
  },
  {
    id: "rust",
    label: "Rust",
    pistonLanguage: "rust",
    extension: "rs",
    aliases: ["rs"],
    packageGroupIds: ["crates"],
  },
  {
    id: "php",
    label: "PHP",
    pistonLanguage: "php",
    extension: "php",
    aliases: ["php8"],
    packageGroupIds: ["composer"],
  },
  {
    id: "ruby",
    label: "Ruby",
    pistonLanguage: "ruby",
    extension: "rb",
    aliases: ["rb"],
    packageGroupIds: ["gem"],
  },
  {
    id: "swift",
    label: "Swift",
    pistonLanguage: "swift",
    extension: "swift",
    aliases: [],
    packageGroupIds: ["spm"],
  },
  {
    id: "kotlin",
    label: "Kotlin",
    pistonLanguage: "kotlin",
    extension: "kt",
    aliases: ["kt"],
    packageGroupIds: ["maven"],
  },
  {
    id: "scala",
    label: "Scala",
    pistonLanguage: "scala",
    extension: "scala",
    aliases: ["sc"],
    packageGroupIds: ["maven"],
  },
  {
    id: "groovy",
    label: "Groovy",
    pistonLanguage: "groovy",
    extension: "groovy",
    aliases: ["gvy"],
    packageGroupIds: ["maven"],
  },
  {
    id: "bash",
    label: "Bash",
    pistonLanguage: "bash",
    extension: "sh",
    aliases: ["sh", "shell", "zsh"],
  },
  {
    id: "powershell",
    label: "PowerShell",
    pistonLanguage: "powershell",
    extension: "ps1",
    aliases: ["ps", "pwsh", "ps1"],
    packageGroupIds: ["psgallery"],
  },
  {
    id: "perl",
    label: "Perl",
    pistonLanguage: "perl",
    extension: "pl",
    aliases: ["pl"],
    packageGroupIds: ["cpan"],
  },
  {
    id: "lua",
    label: "Lua",
    pistonLanguage: "lua",
    extension: "lua",
    aliases: [],
    packageGroupIds: ["luarocks"],
  },
  {
    id: "r",
    label: "R",
    pistonLanguage: "rscript",
    extension: "r",
    aliases: ["r", "rlang"],
    packageGroupIds: ["cran"],
  },
  {
    id: "dart",
    label: "Dart",
    pistonLanguage: "dart",
    extension: "dart",
    aliases: [],
    packageGroupIds: ["pub"],
  },
  {
    id: "elixir",
    label: "Elixir",
    pistonLanguage: "elixir",
    extension: "exs",
    aliases: ["ex", "exs"],
    packageGroupIds: ["hex"],
  },
  {
    id: "erlang",
    label: "Erlang",
    pistonLanguage: "erlang",
    extension: "erl",
    aliases: ["erl", "escript"],
  },
  {
    id: "haskell",
    label: "Haskell",
    pistonLanguage: "haskell",
    extension: "hs",
    aliases: ["hs"],
    packageGroupIds: ["cabal"],
  },
  {
    id: "ocaml",
    label: "OCaml",
    pistonLanguage: "ocaml",
    extension: "ml",
    aliases: ["ml"],
    packageGroupIds: ["opam"],
  },
  {
    id: "fsharp",
    label: "F#",
    pistonLanguage: "fsharp",
    extension: "fsx",
    aliases: ["f#", "fs", "fsi", "fsharp.net"],
    packageGroupIds: ["nuget"],
    preferredPistonRuntime: "dotnet",
  },
  {
    id: "clojure",
    label: "Clojure",
    pistonLanguage: "clojure",
    extension: "clj",
    aliases: ["clj"],
    packageGroupIds: ["maven"],
  },
  {
    id: "nim",
    label: "Nim",
    pistonLanguage: "nim",
    extension: "nim",
    aliases: [],
    packageGroupIds: ["nimble"],
  },
  {
    id: "crystal",
    label: "Crystal",
    pistonLanguage: "crystal",
    extension: "cr",
    aliases: ["cr"],
    packageGroupIds: ["shards"],
  },
  {
    id: "zig",
    label: "Zig",
    pistonLanguage: "zig",
    extension: "zig",
    aliases: [],
  },
  {
    id: "d",
    label: "D",
    pistonLanguage: "d",
    extension: "d",
    aliases: ["dlang", "gdc"],
  },
  {
    id: "fortran",
    label: "Fortran",
    pistonLanguage: "fortran",
    extension: "f90",
    aliases: ["f90", "f95"],
    compileFlag: "-std=f2008",
  },
  {
    id: "pascal",
    label: "Pascal",
    pistonLanguage: "pascal",
    extension: "pas",
    aliases: ["freepascal", "pp"],
  },
  {
    id: "cobol",
    label: "COBOL",
    pistonLanguage: "cobol",
    extension: "cob",
    aliases: ["cob"],
  },
  {
    id: "sql",
    label: "SQL (SQLite)",
    pistonLanguage: "sqlite3",
    extension: "sql",
    aliases: ["sqlite", "sqlite3"],
  },
  {
    id: "julia",
    label: "Julia",
    pistonLanguage: "julia",
    extension: "jl",
    aliases: ["jl"],
  },
  {
    id: "scheme",
    label: "Scheme (Racket)",
    pistonLanguage: "racket",
    extension: "rkt",
    aliases: ["racket", "rkt"],
  },
  {
    id: "common-lisp",
    label: "Common Lisp",
    pistonLanguage: "lisp",
    extension: "lisp",
    aliases: ["lisp", "cl", "sbcl"],
  },
  {
    id: "awk",
    label: "AWK",
    pistonLanguage: "awk",
    extension: "awk",
    aliases: ["gawk"],
  },
  {
    id: "assembly",
    label: "Assembly (NASM)",
    pistonLanguage: "nasm",
    extension: "asm",
    aliases: ["asm", "nasm32", "assembly"],
  },
  {
    id: "coffeescript",
    label: "CoffeeScript",
    pistonLanguage: "coffeescript",
    extension: "coffee",
    aliases: ["coffee"],
    packageGroupIds: ["npm"],
  },
  {
    id: "prolog",
    label: "Prolog",
    pistonLanguage: "prolog",
    extension: "prolog",
    aliases: ["plg"],
  },
  {
    id: "smalltalk",
    label: "Smalltalk",
    pistonLanguage: "smalltalk",
    extension: "st",
    aliases: ["st"],
  },
  {
    id: "raku",
    label: "Raku",
    pistonLanguage: "raku",
    extension: "raku",
    aliases: ["perl6", "p6", "pl6"],
  },
  {
    id: "vlang",
    label: "V",
    pistonLanguage: "vlang",
    extension: "v",
    aliases: ["v"],
  },
  {
    id: "basic",
    label: "BASIC (FreeBASIC)",
    pistonLanguage: "freebasic",
    extension: "bas",
    aliases: ["basic", "fbc", "qbasic", "quickbasic"],
  },
  {
    id: "brainfuck",
    label: "Brainfuck",
    pistonLanguage: "brainfuck",
    extension: "bf",
    aliases: ["bf"],
  },
  {
    id: "octave",
    label: "Octave / MATLAB",
    pistonLanguage: "octave",
    extension: "m",
    aliases: ["matlab", "m"],
  },
  {
    id: "verilog",
    label: "Verilog",
    pistonLanguage: "iverilog",
    extension: "v",
    aliases: ["iverilog", "verilog", "vvp"],
  },
  {
    id: "llvm-ir",
    label: "LLVM IR",
    pistonLanguage: "llvm_ir",
    extension: "ll",
    aliases: ["llvm", "ll"],
  },
  {
    id: "ponylang",
    label: "Pony",
    pistonLanguage: "ponylang",
    extension: "pony",
    aliases: ["pony", "ponyc"],
  },
  {
    id: "emacs-lisp",
    label: "Emacs Lisp",
    pistonLanguage: "emacs",
    extension: "el",
    aliases: ["el", "elisp"],
  },
  {
    id: "forth",
    label: "Forth",
    pistonLanguage: "forth",
    extension: "fth",
    aliases: ["gforth"],
  },
];

const LANGUAGE_INDEX = new Map<string, RunnerLanguage>();

for (const entry of RUNNER_LANGUAGES) {
  const keys = [entry.id, entry.label, entry.pistonLanguage, ...entry.aliases];
  for (const key of keys) {
    const normalized = key.trim().toLowerCase();
    if (!LANGUAGE_INDEX.has(normalized)) LANGUAGE_INDEX.set(normalized, entry);
  }
}

export function runnerLanguageFor(language: string): RunnerLanguage | null {
  if (!language || !language.trim()) return null;
  return LANGUAGE_INDEX.get(language.trim().toLowerCase()) ?? null;
}

export function isRunnerLanguage(language: string): boolean {
  return runnerLanguageFor(language) !== null;
}

export function matchPistonRuntime(
  entry: RunnerLanguage,
  runtimes: PistonRuntimeInfo[],
): PistonRuntimeInfo | null {
  const requested = entry.pistonLanguage.toLowerCase();
  const candidates = runtimes.filter(
    (runtime) =>
      runtime.language.toLowerCase() === requested ||
      runtime.aliases.some((alias) => alias.toLowerCase() === requested),
  );

  if (candidates.length === 0) return null;

  if (entry.preferredPistonRuntime) {
    const preferred = candidates.find(
      (runtime) => runtime.runtime?.toLowerCase() === entry.preferredPistonRuntime?.toLowerCase(),
    );
    if (preferred) return preferred;
  }

  return candidates[0] ?? null;
}

export function publicRunnerLanguages(
  runtimes: PistonRuntimeInfo[] | null,
): PublicRunnerLanguage[] {
  return RUNNER_LANGUAGES.map((entry) => {
    if (!runtimes) return { ...entry, available: null, version: null };
    const match = matchPistonRuntime(entry, runtimes);
    return { ...entry, available: Boolean(match), version: match?.version ?? null };
  });
}
