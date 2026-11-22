import { describe, expect, it } from "vitest";
import { buildExecution, normalizeFiles } from "./commands.js";

describe("normalizeFiles", () => {
  it("accepts safe file names and content", () => {
    const result = normalizeFiles([
      { name: "main.js", content: "console.log(1)\n" },
      { name: "helper_2.js", content: "module.exports = 2;\n" },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(2);
  });

  it("rejects traversal, duplicates, missing fields and oversized files", () => {
    expect(normalizeFiles([{ name: "../main.js", content: "" }]).ok).toBe(false);
    expect(
      normalizeFiles([
        { name: "main.js", content: "" },
        { name: "main.js", content: "" },
      ]).ok,
    ).toBe(false);
    expect(normalizeFiles([{ name: "main.js" }]).ok).toBe(false);
    expect(normalizeFiles([{ name: "main.js", content: "x".repeat(100_001) }]).ok).toBe(false);
    expect(normalizeFiles([]).ok).toBe(false);
    expect(normalizeFiles("main.js").ok).toBe(false);
  });
});

describe("buildExecution", () => {
  const files = [
    { name: "main.js", content: "console.log('js')" },
    { name: "main.ts", content: "console.log('ts')" },
    { name: "main.py", content: "print('py')" },
    { name: "main.sh", content: "echo sh" },
  ];

  it("runs JavaScript with the current Node binary", () => {
    const plan = buildExecution(files, "javascript", ["--flag"]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.command).toBe(process.execPath);
    expect(plan.value.args).toEqual(["main.js", "--flag"]);
    expect(plan.value.source.name).toBe("main.js");
  });

  it("uses Node type stripping for TypeScript", () => {
    const plan = buildExecution(files, "ts");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.args).toEqual(["--experimental-strip-types", "main.ts"]);
  });

  it("runs Python with an isolated dependency path", () => {
    const plan = buildExecution(files, "PY");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.command).toBe("python3");
    expect(plan.value.args).toEqual(["main.py"]);
    expect(plan.value.needsPythonPath).toBe(true);
  });

  it("runs shell scripts", () => {
    const plan = buildExecution(files, "bash");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.value.command).toBe("bash");
    expect(plan.value.args).toEqual(["main.sh"]);
  });

  it("rejects unsupported languages, bad arguments and manifest-only input", () => {
    expect(buildExecution(files, "java").ok).toBe(false);
    expect(buildExecution(files, "javascript", [1]).ok).toBe(false);
    expect(buildExecution([{ name: "package.json", content: "{}" }], "javascript").ok).toBe(false);
  });
});
