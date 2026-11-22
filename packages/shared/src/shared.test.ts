import { describe, expect, it } from "vitest";
import {
  canMergePr,
  createEmptyGitState,
  createRoomSchema,
  detectLanguage,
  hashCode,
  lineDiff,
  makeCommitId,
  makeNotificationId,
  makePrId,
  roomIdSchema,
  signRoomToken,
  slugify,
  verifyRoomToken,
  type GitPullRequest,
} from "./index.js";

const SECRET = "test-secret-that-is-at-least-32-characters-long";

describe("detectLanguage", () => {
  it("recognises common snippets", () => {
    expect(detectLanguage("def greet(name):\n    return f'hi {name}'")).toBe("python");
    expect(detectLanguage("<!doctype html><html><body></body></html>")).toBe("html");
    expect(detectLanguage("SELECT id, title FROM rooms WHERE id = 'abc'")).toBe("sql");
    expect(detectLanguage("const answer = items.map((item) => item.id);")).toBe("javascript");
    expect(detectLanguage("random words with no syntax")).toBe("plaintext");
  });
});

describe("createRoomSchema", () => {
  it("applies safe defaults", () => {
    const parsed = createRoomSchema.parse({});

    expect(parsed.title).toBe("Untitled snippet");
    expect(parsed.language).toBe("javascript");
    expect(parsed.visibility).toBe("public-link");
    expect(parsed.expiresInDays).toBe(7);
  });

  it("rejects unknown languages and bad expiry", () => {
    expect(createRoomSchema.safeParse({ language: "cobol" }).success).toBe(false);
    expect(createRoomSchema.safeParse({ expiresInDays: 0 }).success).toBe(false);
    expect(createRoomSchema.safeParse({ expiresInDays: 91 }).success).toBe(false);
  });
});

describe("roomIdSchema", () => {
  it("accepts URL-safe ids and rejects short or odd ids", () => {
    expect(roomIdSchema.safeParse("abcDEF123").success).toBe(true);
    expect(roomIdSchema.safeParse("short").success).toBe(false);
    expect(roomIdSchema.safeParse("has spaces").success).toBe(false);
    expect(roomIdSchema.safeParse("../etc/passwd").success).toBe(false);
  });
});

describe("room tokens", () => {
  it("round-trips claims", async () => {
    const token = await signRoomToken(
      SECRET,
      { sub: "guest-1", room: "abc123", role: "editor", name: "Ada" },
      120,
    );

    const claims = await verifyRoomToken(SECRET, token);
    expect(claims.sub).toBe("guest-1");
    expect(claims.room).toBe("abc123");
    expect(claims.role).toBe("editor");
    expect(claims.name).toBe("Ada");
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await signRoomToken(
      SECRET,
      { sub: "guest-1", room: "abc123", role: "viewer" },
      120,
    );

    await expect(
      verifyRoomToken("another-secret-that-is-also-long-enough", token),
    ).rejects.toThrow();
  });

  it("refuses a short secret", async () => {
    await expect(
      signRoomToken("too-short", { sub: "a", room: "abc123", role: "editor" }, 60),
    ).rejects.toThrow(/at least 32/);
  });
});

describe("slugify", () => {
  it("produces download-safe names", () => {
    expect(slugify("Two-pointer review!")).toBe("two-pointer-review");
    expect(slugify("   ")).toBe("snippet");
  });
});

function testPr(overrides: Partial<GitPullRequest> = {}): GitPullRequest {
  return {
    id: "pr_1",
    title: "Add feature",
    author: "Ada",
    sourceBranch: "feature",
    sourceCommitId: "c_1",
    baseBranch: "main",
    baseHash: hashCode("base"),
    status: "open",
    aiApproved: true,
    aiScore: 92,
    aiReasons: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("git state", () => {
  it("starts with a main branch and empty history", () => {
    const state = createEmptyGitState();

    expect(state.version).toBe(1);
    expect(state.branches.main?.headCommitId).toBeNull();
    expect(state.commits).toEqual([]);
    expect(state.pullRequests).toEqual([]);
    expect(state.notifications).toEqual([]);
  });

  it("hashes code deterministically", () => {
    expect(hashCode("same code")).toBe(hashCode("same code"));
    expect(hashCode("same code")).not.toBe(hashCode("other code"));
    expect(hashCode("same code")).toMatch(/^[0-9a-f]{8}$/);
  });

  it("creates stable ids from seeds", () => {
    expect(makeCommitId("seed")).toBe(makeCommitId("seed"));
    expect(makePrId("seed")).toBe(makePrId("seed"));
    expect(makeNotificationId("seed")).toBe(makeNotificationId("seed"));
    expect(makeCommitId("seed")).not.toBe(makePrId("seed"));
  });

  it("counts added and removed lines", () => {
    const result = lineDiff("one\ntwo\n", "one\nthree\n");

    expect(result.added).toBe(1);
    expect(result.removed).toBe(1);
    expect(result.diff).toContain("-two");
    expect(result.diff).toContain("+three");
    expect(lineDiff("same\n", "same\n").diff).toBe("");
  });

  it("only allows merges with AI approval and a matching base", () => {
    const baseHash = hashCode("base");

    expect(canMergePr(testPr(), baseHash)).toBe(true);
    expect(canMergePr(testPr({ aiApproved: false }), baseHash)).toBe(false);
    expect(canMergePr(testPr({ status: "merged" }), baseHash)).toBe(false);
    expect(canMergePr(testPr(), hashCode("changed"))).toBe(false);
  });
});
