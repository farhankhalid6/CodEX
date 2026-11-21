import { describe, expect, it } from "vitest";
import { formatCode } from "./format-code";

describe("formatCode", () => {
  it("indents brace languages by two spaces", () => {
    const input = "function add(a,b){\nreturn a+b;\n}";
    expect(formatCode(input, "javascript")).toBe("function add(a,b){\n  return a+b;\n}");
  });

  it("dedents closing brackets and lines with several closers", () => {
    const input = "const x={\na:[1,2]\n});";
    expect(formatCode(input, "javascript")).toBe("const x={\n  a:[1,2]\n});");
  });

  it("does not count brackets inside strings or comments", () => {
    const input = 'const s="{"; // {\nconst n=1;';
    expect(formatCode(input, "typescript")).toBe('const s="{"; // {\nconst n=1;');
  });

  it("pretty prints JSON", () => {
    expect(formatCode('{"a":1,"b":[2,3]}', "json")).toBe(
      '{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}\n',
    );
  });

  it("preserves semantic indentation in Python", () => {
    const input = "def f():\n  if True:\n    return 1";
    expect(formatCode(input, "python")).toBe(input);
  });

  it("keeps blank lines but removes trailing whitespace", () => {
    expect(formatCode("a() {   \n\n\nb()   \n}", "go")).toBe("a() {\n\n\n  b()\n}");
  });
});
