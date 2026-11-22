import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareSource, runSource, runtimeFor, stripPublicTopLevelType } from "./run-code";
import { RUNNER_LANGUAGES, publicRunnerLanguages, runnerLanguageFor } from "./runtime-catalog";
import { PACKAGE_GROUPS, planPackages, publicPackageCatalog } from "./runtime-packages";

describe("stripPublicTopLevelType", () => {
  it("drops public from a top-level class so prog.java compiles", () => {
    const input = "public class Mahn {\n  public static void main(String[] a) {}\n}";
    expect(stripPublicTopLevelType(input)).toBe(
      "class Mahn {\n  public static void main(String[] a) {}\n}",
    );
  });

  it("keeps modifiers that still make sense without public", () => {
    expect(stripPublicTopLevelType("public final class Mahn {}")).toBe("final class Mahn {}");
    expect(stripPublicTopLevelType("public abstract class Base {}")).toBe("abstract class Base {}");
    expect(stripPublicTopLevelType("public record Point(int x) {}")).toBe("record Point(int x) {}");
    expect(stripPublicTopLevelType("public enum Mode { ON }")).toBe("enum Mode { ON }");
  });

  it("leaves nested public types alone", () => {
    const input = "class Outer {\n  public class Inner {}\n}";
    expect(stripPublicTopLevelType(input)).toBe(input);
  });

  it("ignores public inside strings and comments", () => {
    const input = 'class A {\n  // public class Nope\n  String s = "public class Nope";\n}';
    expect(stripPublicTopLevelType(input)).toBe(input);
  });

  it("ignores public inside a text block", () => {
    const input = 'class A {\n  String s = """\npublic class Nope\n""";\n}';
    expect(stripPublicTopLevelType(input)).toBe(input);
  });

  it("does nothing when the class is already named prog", () => {
    const input = "public class prog {}";
    expect(stripPublicTopLevelType(input)).toBe(input);
  });
});

describe("prepareSource", () => {
  it("returns a note only when the Java source was rewritten", () => {
    const java = prepareSource("java", "public class Mahn {}");
    expect(java.code).toBe("class Mahn {}");
    expect(java.note).toContain("prog.java");

    expect(prepareSource("java", "class Mahn {}").note).toBeUndefined();
    expect(prepareSource("c", "public class Mahn {}")).toEqual({
      code: "public class Mahn {}",
    });
  });
});

describe("runtimeFor", () => {
  it("resolves aliases from the catalog and rejects unknown languages", () => {
    expect(runtimeFor("java")?.pistonLanguage).toBe("java");
    expect(runtimeFor("C++")?.pistonLanguage).toBe("c++");
    expect(runtimeFor("kt")?.pistonLanguage).toBe("kotlin");
    expect(runtimeFor("sqlite")?.pistonLanguage).toBe("sqlite3");
    expect(runtimeFor("not-a-language")).toBeNull();
  });

  it("keeps the legacy version field for callers", () => {
    expect(runtimeFor("python")?.version).toBe("*");
  });
});

describe("RUNNER_LANGUAGES", () => {
  it("curates at least 40 resolvable languages with stable ids", () => {
    expect(RUNNER_LANGUAGES.length).toBeGreaterThanOrEqual(40);

    const ids = RUNNER_LANGUAGES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const entry of RUNNER_LANGUAGES) {
      expect(entry.label.length).toBeGreaterThan(0);
      expect(entry.pistonLanguage.length).toBeGreaterThan(0);
      expect(entry.extension).toMatch(/^[a-z0-9+#]+$/);
    }
  });

  it("includes the requested mainstream and niche runtimes", () => {
    for (const id of [
      "javascript",
      "typescript",
      "python",
      "java",
      "c",
      "cpp",
      "csharp",
      "go",
      "rust",
      "php",
      "ruby",
      "swift",
      "kotlin",
      "scala",
      "groovy",
      "bash",
      "powershell",
      "perl",
      "lua",
      "r",
      "dart",
      "elixir",
      "erlang",
      "haskell",
      "ocaml",
      "fsharp",
      "clojure",
      "nim",
      "crystal",
      "zig",
      "d",
      "fortran",
      "pascal",
      "cobol",
      "sql",
      "julia",
      "scheme",
      "common-lisp",
      "awk",
      "assembly",
    ]) {
      expect(runnerLanguageFor(id), id).not.toBeNull();
    }
  });

  it("records optional compile flags and package groups", () => {
    expect(runnerLanguageFor("cpp")?.compileFlag).toBe("-std=c++17");
    expect(runnerLanguageFor("python")?.packageGroupIds).toContain("pip");
    expect(runnerLanguageFor("rust")?.packageGroupIds).toContain("crates");
  });

  it("marks public catalog entries as unknown when the runner list is unavailable", () => {
    const entries = publicRunnerLanguages(null);
    expect(entries).toHaveLength(RUNNER_LANGUAGES.length);
    expect(entries[0]?.available).toBeNull();
    expect(entries[0]?.version).toBeNull();
  });

  it("matches Piston runtimes by name, alias and preferred runtime", () => {
    const entries = publicRunnerLanguages([
      {
        language: "javascript",
        version: "1.32.3",
        aliases: [],
        runtime: "deno",
      },
      {
        language: "javascript",
        version: "18.15.0",
        aliases: ["js"],
        runtime: "node",
      },
      {
        language: "pascal",
        version: "3.2.2",
        aliases: ["freepascal"],
      },
    ]);

    expect(entries.find((entry) => entry.id === "javascript")?.version).toBe("18.15.0");
    expect(entries.find((entry) => entry.id === "pascal")?.available).toBe(true);
    expect(entries.find((entry) => entry.id === "zig")?.available).toBe(false);
  });
});

describe("package catalog", () => {
  it("groups real packages by ecosystem", () => {
    const ids = PACKAGE_GROUPS.map((group) => group.id);
    expect(new Set(ids).size).toBe(ids.length);

    const npm = PACKAGE_GROUPS.find((group) => group.id === "npm");
    const pip = PACKAGE_GROUPS.find((group) => group.id === "pip");
    const maven = PACKAGE_GROUPS.find((group) => group.id === "maven");
    const crates = PACKAGE_GROUPS.find((group) => group.id === "crates");

    expect(npm?.packages.map((pkg) => pkg.id)).toContain("npm:lodash");
    expect(npm?.packages.map((pkg) => pkg.id)).toContain("npm:axios");
    expect(npm?.packages.map((pkg) => pkg.id)).toContain("npm:dayjs");
    expect(pip?.packages.map((pkg) => pkg.id)).toContain("pip:numpy");
    expect(pip?.packages.map((pkg) => pkg.id)).toContain("pip:pandas");
    expect(maven?.packages.map((pkg) => pkg.id)).toContain("maven:com.google.code.gson:gson");
    expect(crates?.packages.map((pkg) => pkg.id)).toContain("crate:tokio");
  });

  it("accepts allowlisted packages for the selected language", () => {
    const plan = planPackages("javascript", ["npm:lodash", "npm:dayjs"]);
    expect(plan.ok).toBe(true);
    expect(plan.packages).toEqual(["npm:lodash", "npm:dayjs"]);
    expect(plan.files[0]?.name).toBe("package.json");
    expect(plan.files[0]?.content).toContain('"lodash": "4.17.21"');
    expect(plan.note).toContain("CodEX backend allowlist");
  });

  it("prepares manifests for other ecosystems", () => {
    expect(planPackages("python", ["pip:requests"]).files[0]?.name).toBe("requirements.txt");
    expect(planPackages("java", ["maven:junit:junit"]).files[0]?.name).toBe("pom.xml");
    expect(planPackages("go", ["go:github.com/gin-gonic/gin"]).files[0]?.name).toBe("go.mod");
  });

  it("rejects packages outside the selected language allowlist", () => {
    const rejected = planPackages("javascript", ["pip:requests"]);
    expect(rejected.ok).toBe(false);
    expect(rejected.error).toContain("not in the allowlist");
    expect(rejected.files).toEqual([]);
  });

  it("rejects unknown, duplicate and oversized selections", () => {
    expect(planPackages("python", ["pip:not-real"]).error).toContain("not in the allowlist");
    expect(planPackages("python", ["pip:requests", "pip:requests"]).error).toContain(
      "more than once",
    );
    expect(planPackages("python", Array(13).fill("pip:requests")).error).toContain("at most 12");
    expect(planPackages("brainfuck", ["pip:requests"]).error).toContain("no allowlisted packages");
  });

  it("returns an empty plan when no packages are requested", () => {
    const plan = planPackages("javascript", []);
    expect(plan).toEqual({ ok: true, packages: [], labels: [], files: [], note: "" });
  });

  it("serializes the public package catalog without runtime state", () => {
    const catalog = publicPackageCatalog();
    expect(catalog.length).toBe(PACKAGE_GROUPS.length);
    expect(catalog[0]).not.toBe(PACKAGE_GROUPS[0]);
    expect(catalog[0]?.packages[0]).not.toBe(PACKAGE_GROUPS[0]?.packages[0]);
  });
});

describe("runner selection", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function jsonResponse(value: unknown): Response {
    return new Response(JSON.stringify(value), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }

  it("sends package ids and the shared token to the managed primary", async () => {
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubEnv("RUNNER_API_URL", "https://runner-managed.test");
    vi.stubEnv("RUNNER_FALLBACK_URL", "https://piston-managed.test");
    vi.stubEnv("RUNNER_API_TOKEN", "test-token");
    vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      requests.push({ url, init });

      if (url.endsWith("/runtimes")) {
        return jsonResponse([
          { language: "javascript", version: "22.0.0", aliases: [], runtime: "node" },
        ]);
      }

      return jsonResponse({
        run: { stdout: "managed", stderr: "", output: "", code: 0, signal: null },
      });
    });

    const result = await runSource({
      language: "javascript",
      code: "console.log(1)",
      packages: ["npm:lodash"],
    });

    expect(result.runner).toBe("self-hosted");
    expect(result.stdout).toBe("managed");

    const execute = requests.find((request) => request.url.endsWith("/execute"));
    const body = JSON.parse(String(execute?.init?.body)) as { packages?: string[] };
    expect(body.packages).toEqual(["npm:lodash"]);
    expect((execute?.init?.headers as Record<string, string>).authorization).toBe(
      "Bearer test-token",
    );
  });

  it("uses the fallback when the primary lacks the language", async () => {
    const executed: string[] = [];
    vi.stubEnv("RUNNER_API_URL", "https://runner-fallback.test");
    vi.stubEnv("RUNNER_FALLBACK_URL", "https://piston-fallback.test");
    vi.stubGlobal("fetch", async (input: unknown) => {
      const url = String(input);

      if (url.endsWith("/runtimes")) {
        if (url.includes("runner-fallback.test")) {
          return jsonResponse([{ language: "javascript", version: "22.0.0", aliases: [] }]);
        }
        return jsonResponse([{ language: "java", version: "21.0.0", aliases: [] }]);
      }

      executed.push(url);
      return jsonResponse({
        run: { stdout: "fallback", stderr: "", output: "", code: 0, signal: null },
      });
    });

    const result = await runSource({ language: "java", code: "class prog {}" });

    expect(result.runner).toBe("piston");
    expect(result.stdout).toBe("fallback");
    expect(result.note).toContain("fallback runner");
    expect(executed.length).toBe(1);
    expect(executed[0]).toContain("piston-fallback.test");
  });
});
