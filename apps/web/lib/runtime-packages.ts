import { runnerLanguageFor } from "./runtime-catalog";

export interface PackageDefinition {
  id: string;
  label: string;
  version: string;
}

export interface PackageGroup {
  id: string;
  label: string;
  ecosystem: string;
  manifestFile: string;
  packages: PackageDefinition[];
}

export interface RunnerFile {
  name: string;
  content: string;
}

export interface PackagePlan {
  ok: boolean;
  error?: string;
  packages: string[];
  labels: string[];
  files: RunnerFile[];
  note: string;
}

export const PACKAGE_GROUPS: PackageGroup[] = [
  {
    id: "npm",
    label: "npm",
    ecosystem: "npm",
    manifestFile: "package.json",
    packages: [
      { id: "npm:lodash", label: "Lodash", version: "4.17.21" },
      { id: "npm:axios", label: "Axios", version: "1.7.7" },
      { id: "npm:dayjs", label: "Day.js", version: "1.11.13" },
      { id: "npm:chalk", label: "Chalk", version: "5.3.0" },
      { id: "npm:express", label: "Express", version: "4.21.0" },
      { id: "npm:zod", label: "Zod", version: "3.23.8" },
      { id: "npm:nanoid", label: "Nano ID", version: "5.0.7" },
      { id: "npm:commander", label: "Commander", version: "12.1.0" },
    ],
  },
  {
    id: "pip",
    label: "pip",
    ecosystem: "pip",
    manifestFile: "requirements.txt",
    packages: [
      { id: "pip:requests", label: "Requests", version: "2.32.3" },
      { id: "pip:numpy", label: "NumPy", version: "2.1.1" },
      { id: "pip:pandas", label: "pandas", version: "2.2.3" },
      { id: "pip:flask", label: "Flask", version: "3.0.3" },
      { id: "pip:fastapi", label: "FastAPI", version: "0.115.0" },
      { id: "pip:beautifulsoup4", label: "Beautiful Soup", version: "4.12.3" },
      { id: "pip:pytest", label: "pytest", version: "8.3.3" },
      { id: "pip:scipy", label: "SciPy", version: "1.14.1" },
    ],
  },
  {
    id: "maven",
    label: "Maven Central",
    ecosystem: "maven",
    manifestFile: "pom.xml",
    packages: [
      { id: "maven:com.google.code.gson:gson", label: "Gson", version: "2.11.0" },
      {
        id: "maven:com.fasterxml.jackson.core:jackson-databind",
        label: "Jackson Databind",
        version: "2.17.2",
      },
      { id: "maven:junit:junit", label: "JUnit 4", version: "4.13.2" },
      {
        id: "maven:org.junit.jupiter:junit-jupiter",
        label: "JUnit 5",
        version: "5.11.0",
      },
      {
        id: "maven:org.apache.commons:commons-lang3",
        label: "Commons Lang",
        version: "3.17.0",
      },
      { id: "maven:org.slf4j:slf4j-api", label: "SLF4J API", version: "2.0.16" },
    ],
  },
  {
    id: "crates",
    label: "crates.io",
    ecosystem: "crates",
    manifestFile: "Cargo.toml",
    packages: [
      { id: "crate:serde", label: "Serde", version: "1.0.210" },
      { id: "crate:tokio", label: "Tokio", version: "1.40.0" },
      { id: "crate:regex", label: "Regex", version: "1.11.0" },
      { id: "crate:anyhow", label: "Anyhow", version: "1.0.89" },
      { id: "crate:clap", label: "Clap", version: "4.5.20" },
      { id: "crate:reqwest", label: "Reqwest", version: "0.12.7" },
      { id: "crate:chrono", label: "Chrono", version: "0.4.38" },
    ],
  },
  {
    id: "gomod",
    label: "Go modules",
    ecosystem: "gomod",
    manifestFile: "go.mod",
    packages: [
      { id: "go:github.com/gin-gonic/gin", label: "Gin", version: "v1.10.0" },
      { id: "go:github.com/gofiber/fiber/v2", label: "Fiber", version: "v2.52.5" },
      { id: "go:github.com/stretchr/testify", label: "Testify", version: "v1.9.0" },
      { id: "go:github.com/google/uuid", label: "Google UUID", version: "v1.6.0" },
      { id: "go:golang.org/x/exp", label: "Go exp", version: "v0.0.0-20240909161429-701f63a606c0" },
    ],
  },
  {
    id: "gem",
    label: "RubyGems",
    ecosystem: "gem",
    manifestFile: "Gemfile",
    packages: [
      { id: "gem:rails", label: "Rails", version: "7.2.1" },
      { id: "gem:sinatra", label: "Sinatra", version: "4.0.4" },
      { id: "gem:rspec", label: "RSpec", version: "3.13.0" },
      { id: "gem:nokogiri", label: "Nokogiri", version: "1.16.6" },
      { id: "gem:httparty", label: "HTTParty", version: "0.22.0" },
      { id: "gem:devise", label: "Devise", version: "4.9.4" },
    ],
  },
  {
    id: "composer",
    label: "Packagist",
    ecosystem: "composer",
    manifestFile: "composer.json",
    packages: [
      { id: "composer:symfony/console", label: "Symfony Console", version: "^6.4" },
      { id: "composer:laravel/framework", label: "Laravel", version: "^11.0" },
      { id: "composer:guzzlehttp/guzzle", label: "Guzzle", version: "^7.8" },
      { id: "composer:phpunit/phpunit", label: "PHPUnit", version: "^11.0" },
      { id: "composer:monolog/monolog", label: "Monolog", version: "^3.7" },
      { id: "composer:vlucas/phpdotenv", label: "phpdotenv", version: "^5.6" },
    ],
  },
  {
    id: "nuget",
    label: "NuGet",
    ecosystem: "nuget",
    manifestFile: "packages.config",
    packages: [
      { id: "nuget:Newtonsoft.Json", label: "Json.NET", version: "13.0.3" },
      { id: "nuget:Serilog", label: "Serilog", version: "4.0.1" },
      { id: "nuget:xunit", label: "xUnit", version: "2.9.2" },
      { id: "nuget:FluentAssertions", label: "FluentAssertions", version: "6.12.0" },
      { id: "nuget:Dapper", label: "Dapper", version: "2.1.35" },
    ],
  },
  {
    id: "cabal",
    label: "Hackage",
    ecosystem: "cabal",
    manifestFile: "codeshare-run.cabal",
    packages: [
      { id: "cabal:aeson", label: "Aeson", version: "2.2.2.0" },
      { id: "cabal:text", label: "Text", version: "2.0.2" },
      { id: "cabal:containers", label: "Containers", version: "0.6.7" },
      { id: "cabal:http-conduit", label: "http-conduit", version: "2.3.9" },
      { id: "cabal:hspec", label: "Hspec", version: "2.11.7" },
    ],
  },
  {
    id: "pub",
    label: "pub.dev",
    ecosystem: "pub",
    manifestFile: "pubspec.yaml",
    packages: [
      { id: "pub:http", label: "http", version: "^1.2.2" },
      { id: "pub:dio", label: "Dio", version: "^5.5.0" },
      { id: "pub:json_annotation", label: "json_annotation", version: "^4.9.0" },
      { id: "pub:test", label: "test", version: "^1.25.0" },
      { id: "pub:intl", label: "intl", version: "^0.19.0" },
    ],
  },
  {
    id: "hex",
    label: "Hex",
    ecosystem: "hex",
    manifestFile: "mix.exs",
    packages: [
      { id: "hex:plug", label: "Plug", version: "~> 1.16" },
      { id: "hex:poison", label: "Poison", version: "~> 5.0" },
      { id: "hex:ecto", label: "Ecto", version: "~> 3.12" },
      { id: "hex:ex_unit", label: "ExUnit", version: "~> 1.14" },
      { id: "hex:httpoison", label: "HTTPoison", version: "~> 2.2" },
    ],
  },
  {
    id: "opam",
    label: "opam",
    ecosystem: "opam",
    manifestFile: "codeshare-run.opam",
    packages: [
      { id: "opam:core", label: "Core", version: "v0.16.1" },
      { id: "opam:yojson", label: "Yojson", version: "2.2.2" },
      { id: "opam:cohttp", label: "Cohttp", version: "5.0.0" },
      { id: "opam:alcotest", label: "Alcotest", version: "1.8.0" },
      { id: "opam:cmdliner", label: "Cmdliner", version: "1.3.0" },
    ],
  },
  {
    id: "luarocks",
    label: "LuaRocks",
    ecosystem: "luarocks",
    manifestFile: "codeshare-run.rockspec",
    packages: [
      { id: "luarocks:luasocket", label: "LuaSocket", version: "3.0-rc1" },
      { id: "luarocks:lpeg", label: "LPeg", version: "1.1.0" },
      { id: "luarocks:serpent", label: "Serpent", version: "0.30" },
      { id: "luarocks:penlight", label: "Penlight", version: "1.14.0" },
    ],
  },
  {
    id: "shards",
    label: "Shards",
    ecosystem: "shards",
    manifestFile: "shard.yml",
    packages: [
      { id: "shard:kemal", label: "Kemal", version: "1.4.0" },
      { id: "shard:crystal-db", label: "crystal-db", version: "0.13.0" },
      { id: "shard:json", label: "JSON", version: "0.3.3" },
      { id: "shard:spec", label: "Spec", version: "0.1.0" },
    ],
  },
  {
    id: "nimble",
    label: "Nimble",
    ecosystem: "nimble",
    manifestFile: "codeshare.nimble",
    packages: [
      { id: "nimble:jester", label: "Jester", version: "0.7.0" },
      { id: "nimble:norm", label: "Norm", version: "0.6.4" },
      { id: "nimble:jsony", label: "Jsony", version: "1.1.2" },
      { id: "nimble:nimbleparsing", label: "NimbleParsing", version: "5.2.0" },
    ],
  },
  {
    id: "spm",
    label: "Swift Package Manager",
    ecosystem: "spm",
    manifestFile: "Package.resolved",
    packages: [
      { id: "spm:Alamofire", label: "Alamofire", version: "5.10.0" },
      { id: "spm:SwiftyJSON", label: "SwiftyJSON", version: "5.0.2" },
      { id: "spm:SnapKit", label: "SnapKit", version: "5.7.1" },
    ],
  },
  {
    id: "psgallery",
    label: "PowerShell Gallery",
    ecosystem: "psgallery",
    manifestFile: "requirements.psd1",
    packages: [
      { id: "psgallery:Pester", label: "Pester", version: "5.6.1" },
      { id: "psgallery:PSScriptAnalyzer", label: "PSScriptAnalyzer", version: "1.21.0" },
    ],
  },
  {
    id: "cran",
    label: "CRAN",
    ecosystem: "cran",
    manifestFile: "DESCRIPTION",
    packages: [
      { id: "cran:ggplot2", label: "ggplot2", version: "3.5.1" },
      { id: "cran:dplyr", label: "dplyr", version: "1.1.4" },
      { id: "cran:tidyr", label: "tidyr", version: "1.3.1" },
      { id: "cran:shiny", label: "Shiny", version: "1.9.1" },
    ],
  },
  {
    id: "cpan",
    label: "CPAN",
    ecosystem: "cpan",
    manifestFile: "cpanfile",
    packages: [
      { id: "cpan:Mojolicious", label: "Mojolicious", version: "9.38" },
      { id: "cpan:DBI", label: "DBI", version: "1.643" },
      { id: "cpan:JSON::PP", label: "JSON::PP", version: "4.07" },
    ],
  },
];

const GROUP_INDEX = new Map(PACKAGE_GROUPS.map((group) => [group.id, group]));
const PACKAGE_INDEX = new Map<string, { group: PackageGroup; pkg: PackageDefinition }>();

for (const group of PACKAGE_GROUPS) {
  for (const pkg of group.packages) PACKAGE_INDEX.set(pkg.id, { group, pkg });
}

function bareId(pkg: PackageDefinition): string {
  return pkg.id.slice(pkg.id.indexOf(":") + 1);
}

function renderNpm(selected: PackageDefinition[]): RunnerFile {
  const dependencies = Object.fromEntries(selected.map((pkg) => [bareId(pkg), pkg.version]));
  const content = {
    name: "codeshare-run",
    private: true,
    dependencies,
  };
  return { name: "package.json", content: `${JSON.stringify(content, null, 2)}\n` };
}

function renderPip(selected: PackageDefinition[]): RunnerFile {
  const lines = selected.map((pkg) => `${bareId(pkg)}==${pkg.version}`);
  return { name: "requirements.txt", content: `${lines.join("\n")}\n` };
}

function renderMaven(selected: PackageDefinition[]): RunnerFile {
  const dependencies = selected
    .map((pkg) => {
      const [groupId, artifactId] = bareId(pkg).split(":");
      return [
        "    <dependency>",
        `      <groupId>${groupId ?? ""}</groupId>`,
        `      <artifactId>${artifactId ?? ""}</artifactId>`,
        `      <version>${pkg.version}</version>`,
        "    </dependency>",
      ].join("\n");
    })
    .join("\n");
  const content = [
    '<project xmlns="http://maven.apache.org/POM/4.0.0">',
    "  <modelVersion>4.0.0</modelVersion>",
    "  <groupId>run.codeshare</groupId>",
    "  <artifactId>codeshare-run</artifactId>",
    "  <version>0.1.0</version>",
    "  <dependencies>",
    dependencies,
    "  </dependencies>",
    "</project>",
    "",
  ].join("\n");
  return { name: "pom.xml", content };
}

function renderCrates(selected: PackageDefinition[]): RunnerFile {
  const dependencies = selected.map((pkg) => `${bareId(pkg)} = "${pkg.version}"`);
  const content = [
    "[package]",
    'name = "codeshare-run"',
    'version = "0.1.0"',
    'edition = "2021"',
    "",
    "[dependencies]",
    ...dependencies,
    "",
  ].join("\n");
  return { name: "Cargo.toml", content };
}

function renderGomod(selected: PackageDefinition[]): RunnerFile {
  const requirements = selected.map((pkg) => `\t${bareId(pkg)} ${pkg.version}`);
  const content = [
    "module codeshare.run",
    "",
    "go 1.21",
    "",
    "require (",
    ...requirements,
    ")",
    "",
  ].join("\n");
  return { name: "go.mod", content };
}

function renderGem(selected: PackageDefinition[]): RunnerFile {
  const lines = selected.map((pkg) => `gem "${bareId(pkg)}", "${pkg.version}"`);
  const content = ['source "https://rubygems.org"', "", ...lines, ""].join("\n");
  return { name: "Gemfile", content };
}

function renderComposer(selected: PackageDefinition[]): RunnerFile {
  const require = Object.fromEntries(selected.map((pkg) => [bareId(pkg), pkg.version]));
  const content = `${JSON.stringify({ require }, null, 2)}\n`;
  return { name: "composer.json", content };
}

function renderNuget(selected: PackageDefinition[]): RunnerFile {
  const packages = selected
    .map(
      (pkg) =>
        `  <package id="${bareId(pkg)}" version="${pkg.version}" targetFramework="net8.0" />`,
    )
    .join("\n");
  const content = ["<packages>", packages, "</packages>", ""].join("\n");
  return { name: "packages.config", content };
}

function renderCabal(selected: PackageDefinition[]): RunnerFile {
  const dependencies = selected.map((pkg) => `${bareId(pkg)} ==${pkg.version}`).join(", ");
  const content = [
    "cabal-version: 2.4",
    "name: codeshare-run",
    "version: 0.1.0.0",
    "build-type: Simple",
    "",
    "executable codeshare-run",
    "  main-is: Main.hs",
    `  build-depends: base >=4.14 && <5, ${dependencies}`,
    "  default-language: Haskell2010",
    "",
  ].join("\n");
  return { name: "codeshare-run.cabal", content };
}

function renderPub(selected: PackageDefinition[]): RunnerFile {
  const lines = selected.map((pkg) => `  ${bareId(pkg)}: ${pkg.version}`);
  const content = [
    "name: codeshare_run",
    "environment:",
    '  sdk: ">=3.0.0 <4.0.0"',
    "dependencies:",
    ...lines,
    "",
  ].join("\n");
  return { name: "pubspec.yaml", content };
}

function renderHex(selected: PackageDefinition[]): RunnerFile {
  const deps = selected.map((pkg) => `      {:${bareId(pkg)}, "${pkg.version}"}`);
  const content = [
    "defmodule CodeshareRun.MixProject do",
    "  use Mix.Project",
    "",
    '  def project, do: [app: :codeshare_run, version: "0.1.0", elixir: "~> 1.11"]',
    "",
    "  defp deps do",
    "    [",
    ...deps,
    "    ]",
    "  end",
    "end",
    "",
  ].join("\n");
  return { name: "mix.exs", content };
}

function renderOpam(selected: PackageDefinition[]): RunnerFile {
  const deps = selected.map((pkg) => `"${bareId(pkg)}" {= "${pkg.version}"}`).join(" ");
  const content = [
    'opam-version: "2.0"',
    'name: "codeshare-run"',
    'version: "0.1.0"',
    `depends: [ "ocaml" {>= "4.12"} ${deps} ]`,
    "",
  ].join("\n");
  return { name: "codeshare-run.opam", content };
}

function renderLuarocks(selected: PackageDefinition[]): RunnerFile {
  const lines = selected.map((pkg) => `  "${bareId(pkg)}" "${pkg.version}"`);
  const content = [
    'package = "codeshare-run"',
    'version = "0.1.0-1"',
    "dependencies = {",
    ...lines,
    "}",
    "",
  ].join("\n");
  return { name: "codeshare-run.rockspec", content };
}

function renderShards(selected: PackageDefinition[]): RunnerFile {
  const dependencies = selected.map((pkg) => `  ${bareId(pkg)}: ${pkg.version}`);
  const content = [
    "name: codeshare-run",
    "version: 0.1.0",
    "dependencies:",
    ...dependencies,
    "",
  ].join("\n");
  return { name: "shard.yml", content };
}

function renderNimble(selected: PackageDefinition[]): RunnerFile {
  const requires = selected.map((pkg) => `requires "${bareId(pkg)} >= ${pkg.version}"`);
  const content = [
    'version = "0.1.0"',
    'author = "CodEX"',
    'description = "CodEX runner packages"',
    'license = "MIT"',
    ...requires,
    "",
  ].join("\n");
  return { name: "codeshare.nimble", content };
}

function renderSpm(selected: PackageDefinition[]): RunnerFile {
  const pins = selected.map(
    (pkg) => `    { "package": "${bareId(pkg)}", "version": "${pkg.version}" }`,
  );
  const content = ["{", '  "pins": [', pins.join(",\n"), "  ],", '  "version": 1', "}", ""].join(
    "\n",
  );
  return { name: "Package.resolved", content };
}

function renderPsgallery(selected: PackageDefinition[]): RunnerFile {
  const entries = selected.map((pkg) => `${bareId(pkg)} = "${pkg.version}"`);
  const content = ["@{", ...entries.map((entry) => `  ${entry}`), "}", ""].join("\n");
  return { name: "requirements.psd1", content };
}

function renderCran(selected: PackageDefinition[]): RunnerFile {
  const imports = selected.map((pkg) => bareId(pkg)).join(", ");
  const content = ["Package: codeshare-run", "Version: 0.1.0", `Imports: ${imports}`, ""].join(
    "\n",
  );
  return { name: "DESCRIPTION", content };
}

function renderCpan(selected: PackageDefinition[]): RunnerFile {
  const lines = selected.map((pkg) => `requires "${bareId(pkg)}", "${pkg.version}";`);
  return { name: "cpanfile", content: `${lines.join("\n")}\n` };
}

function renderManifest(group: PackageGroup, selected: PackageDefinition[]): RunnerFile {
  switch (group.ecosystem) {
    case "npm":
      return renderNpm(selected);
    case "pip":
      return renderPip(selected);
    case "maven":
      return renderMaven(selected);
    case "crates":
      return renderCrates(selected);
    case "gomod":
      return renderGomod(selected);
    case "gem":
      return renderGem(selected);
    case "composer":
      return renderComposer(selected);
    case "nuget":
      return renderNuget(selected);
    case "cabal":
      return renderCabal(selected);
    case "pub":
      return renderPub(selected);
    case "hex":
      return renderHex(selected);
    case "opam":
      return renderOpam(selected);
    case "luarocks":
      return renderLuarocks(selected);
    case "shards":
      return renderShards(selected);
    case "nimble":
      return renderNimble(selected);
    case "spm":
      return renderSpm(selected);
    case "psgallery":
      return renderPsgallery(selected);
    case "cran":
      return renderCran(selected);
    case "cpan":
      return renderCpan(selected);
    default:
      return {
        name: group.manifestFile,
        content: `${selected.map((pkg) => `${bareId(pkg)} ${pkg.version}`).join("\n")}\n`,
      };
  }
}

export function packageLabel(id: string): string | null {
  return PACKAGE_INDEX.get(id)?.pkg.label ?? null;
}

export function planPackages(language: string, requested: string[] | undefined): PackagePlan {
  const entry = runnerLanguageFor(language);
  const empty: PackagePlan = { ok: true, packages: [], labels: [], files: [], note: "" };

  if (!entry) return empty;
  if (!requested || requested.length === 0) return empty;

  if (requested.length > 12) {
    return { ...empty, ok: false, error: "Select at most 12 packages per run." };
  }

  const allowed = new Map<string, { group: PackageGroup; pkg: PackageDefinition }>();
  for (const groupId of entry.packageGroupIds ?? []) {
    const group = GROUP_INDEX.get(groupId);
    if (!group) continue;
    for (const pkg of group.packages) allowed.set(pkg.id, { group, pkg });
  }

  if (allowed.size === 0) {
    return { ...empty, ok: false, error: `${entry.label} has no allowlisted packages.` };
  }

  const selected: Array<{ group: PackageGroup; pkg: PackageDefinition }> = [];
  for (const rawId of requested) {
    const id = rawId.trim();
    if (!id) return { ...empty, ok: false, error: "Package ids cannot be empty." };
    if (selected.some((item) => item.pkg.id === id)) {
      return { ...empty, ok: false, error: `Package ${id} was selected more than once.` };
    }
    const match = allowed.get(id);
    if (!match) {
      return {
        ...empty,
        ok: false,
        error: `Package ${id} is not in the allowlist for ${entry.label}.`,
      };
    }
    selected.push(match);
  }

  const files: RunnerFile[] = [];
  const fileNames = new Set<string>();
  for (const group of new Set(selected.map((item) => item.group))) {
    const groupPackages = selected.filter((item) => item.group === group).map((item) => item.pkg);
    const file = renderManifest(group, groupPackages);
    if (fileNames.has(file.name)) continue;
    fileNames.add(file.name);
    files.push(file);
  }

  const note = selected.length
    ? `Package manifest${files.length === 1 ? "" : "s"} prepared for ${files
        .map((file) => file.name)
        .join(
          ", ",
        )}. Packages come from the CodEX backend allowlist; a configured self-hosted runner installs the pinned versions, while fallback runners may only preinstall a subset.`
    : "";

  return {
    ok: true,
    packages: selected.map((item) => item.pkg.id),
    labels: selected.map((item) => item.pkg.label),
    files,
    note,
  };
}

export function publicPackageCatalog(): PackageGroup[] {
  return PACKAGE_GROUPS.map((group) => ({
    ...group,
    packages: group.packages.map((pkg) => ({ ...pkg })),
  }));
}
