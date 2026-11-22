import { describe, expect, it } from "vitest";
import { prepareSource, runtimeFor, stripPublicTopLevelType } from "./run-code";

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
  it("resolves aliases and rejects unknown languages", () => {
    expect(runtimeFor("java")?.id).toBe("openjdk-jdk-21+35");
    expect(runtimeFor("C++")?.id).toBe("gcc-13.2.0");
    expect(runtimeFor("kt")).toBeNull();
    expect(runtimeFor("kotlin")).toBeNull();
  });
});
