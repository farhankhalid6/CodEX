import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeBasePath } from "./base-path";

async function loadWithBasePath(value: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", value);
  return import("./base-path");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("normalizeBasePath", () => {
  it("returns an empty string for empty or root values", () => {
    expect(normalizeBasePath(undefined)).toBe("");
    expect(normalizeBasePath("")).toBe("");
    expect(normalizeBasePath("/")).toBe("");
  });

  it("adds a leading slash and strips trailing or duplicate slashes", () => {
    expect(normalizeBasePath("codex")).toBe("/codex");
    expect(normalizeBasePath("/codex/")).toBe("/codex");
    expect(normalizeBasePath("//codex//")).toBe("/codex");
  });
});

describe("withBasePath", () => {
  it("prefixes app-relative paths when a base path is configured", async () => {
    const { withBasePath } = await loadWithBasePath("/codex");

    expect(withBasePath("/api/rooms")).toBe("/codex/api/rooms");
    expect(withBasePath("/r/abc123")).toBe("/codex/r/abc123");
    expect(withBasePath("/codex/api/rooms")).toBe("/codex/api/rooms");
    expect(withBasePath("/codex?view=1")).toBe("/codex?view=1");
    expect(withBasePath("/codex#top")).toBe("/codex#top");
    expect(withBasePath("https://example.com/api/rooms")).toBe("https://example.com/api/rooms");
    expect(withBasePath("relative/path")).toBe("relative/path");
  });

  it("leaves app-relative paths untouched without a base path", async () => {
    const { withBasePath } = await loadWithBasePath("");

    expect(withBasePath("/api/rooms")).toBe("/api/rooms");
    expect(withBasePath("/codex/api/rooms")).toBe("/codex/api/rooms");
  });
});
