import { describe, expect, it } from "vitest";
import {
  canMergePr,
  cherryPickCommit,
  createEmptyGitState,
  createRoomSchema,
  detectLanguage,
  hashCode,
  isGitState,
  lineDiff,
  makeCommitId,
  makeNotificationId,
  makePrId,
  mergeThreeWay,
  prBaseChanged,
  prMergePreview,
  rebasePrOntoCode,
  refreshPrBase,
  roomIdSchema,
  signRoomToken,
  slugify,
  updatePrHead,
  verifyRoomToken,
  withBranchDeleted,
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

  it("cherry-picks a published commit without moving the branch head", () => {
    const source = {
      id: "c_1",
      message: "feature",
      author: "Ada",
      codeHash: hashCode("feature\n"),
      code: "feature\n",
      packages: ["npm:lodash"],
      createdAt: "2026-01-01T00:00:00.000Z",
      parentId: null,
      branch: "feature",
    };
    const state = { ...createEmptyGitState(), commits: [source] };

    const picked = cherryPickCommit(state, source, "main", null, (code, parentId) => ({
      id: "c_2",
      message: `Cherry-pick: ${source.message}`,
      author: "Grace",
      codeHash: hashCode(code),
      code,
      packages: source.packages,
      createdAt: "2026-01-02T00:00:00.000Z",
      parentId,
      branch: "main",
    }));

    expect(picked?.commit.id).toBe("c_2");
    expect(picked?.commit.parentId).toBeNull();
    expect(picked?.commit.code).toBe("feature\n");
    expect(picked?.commit.branch).toBe("main");
    expect(picked?.state.commits[0]?.id).toBe("c_2");
    expect(picked?.state.branches.main.headCommitId).toBeNull();
    expect(
      cherryPickCommit(state, { ...source, code: undefined }, "main", null, () => source),
    ).toBe(null);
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

describe("mergeThreeWay", () => {
  it("takes the other side when one side is unchanged", () => {
    const base = "one\ntwo\n";
    const incoming = "one\nTWO\n";

    expect(mergeThreeWay(base, base, incoming)).toEqual({
      code: incoming,
      conflicts: 0,
      clean: true,
    });
    expect(mergeThreeWay(base, incoming, base)).toEqual({
      code: incoming,
      conflicts: 0,
      clean: true,
    });
    expect(mergeThreeWay(base, incoming, incoming)).toEqual({
      code: incoming,
      conflicts: 0,
      clean: true,
    });
  });

  it("combines non-overlapping replacements and insertions", () => {
    const base = "one\ntwo\nthree\nfour\n";
    const current = "ONE\ntwo\nthree\nfour\n";
    const incoming = "one\ntwo\nthree\nFOUR\n";

    expect(mergeThreeWay(base, current, incoming)).toEqual({
      code: "ONE\ntwo\nthree\nFOUR\n",
      conflicts: 0,
      clean: true,
    });
    expect(mergeThreeWay("a\nc\n", "a\nb\nc\n", "a\nc\nd\n").code).toBe("a\nb\nc\nd\n");
  });

  it("emits conflict markers for overlapping changes", () => {
    const result = mergeThreeWay(
      "one\ntwo\nthree\n",
      "one\nCURRENT\nthree\n",
      "one\nINCOMING\nthree\n",
    );

    expect(result.conflicts).toBe(1);
    expect(result.clean).toBe(false);
    expect(result.code).toBe(
      "one\n<<<<<<< shared\nCURRENT\n=======\nINCOMING\n>>>>>>> incoming\nthree\n",
    );
  });

  it("keeps identical overlapping changes clean", () => {
    const result = mergeThreeWay("a\nb\nc\nd\ne\n", "A\nb\nX\nd\ne\n", "a\nb\nX\nd\nE\n");

    expect(result).toEqual({ code: "A\nb\nX\nd\nE\n", conflicts: 0, clean: true });
  });
});

describe("git pull request helpers", () => {
  it("detects base changes from baseCode or the legacy hash", () => {
    expect(prBaseChanged(testPr({ baseCode: "base\n" }), "base\n")).toBe(false);
    expect(prBaseChanged(testPr({ baseCode: "base\n" }), "next\n")).toBe(true);

    const legacy = testPr({ baseCode: undefined, baseHash: hashCode("base\n") });
    expect(prBaseChanged(legacy, "base\n")).toBe(false);
    expect(prBaseChanged(legacy, "next\n")).toBe(true);
  });

  it("resets AI review when the base is refreshed", () => {
    const pr = testPr({
      aiApproved: true,
      aiScore: 92,
      aiReasons: ["looks good"],
      reviewedAt: "2026-01-02T00:00:00.000Z",
    });

    const refreshed = refreshPrBase(pr, "next\n");

    expect(refreshed.baseCode).toBe("next\n");
    expect(refreshed.baseHash).toBe(hashCode("next\n"));
    expect(refreshed.status).toBe("open");
    expect(refreshed.aiApproved).toBe(false);
    expect(refreshed.aiScore).toBeNull();
    expect(refreshed.aiReasons).toEqual([]);
    expect(refreshed.reviewedAt).toBeUndefined();
    expect(pr.aiApproved).toBe(true);
    expect(pr.baseCode).toBeUndefined();
  });

  it("resets AI review when the head moves", () => {
    const pr = testPr({
      aiApproved: true,
      aiScore: 80,
      aiReasons: ["approved"],
      reviewedAt: "2026-01-02T00:00:00.000Z",
    });

    const updated = updatePrHead(pr, "c_2");

    expect(updated.sourceCommitId).toBe("c_2");
    expect(updated.aiApproved).toBe(false);
    expect(updated.aiScore).toBeNull();
    expect(updated.aiReasons).toEqual([]);
    expect(updated.reviewedAt).toBeUndefined();
    expect(updated.baseHash).toBe(pr.baseHash);
    expect(pr.sourceCommitId).toBe("c_1");
  });

  it("previews a merge against the source commit", () => {
    const state = {
      ...createEmptyGitState(),
      commits: [
        {
          id: "c_1",
          message: "feature",
          author: "Ada",
          codeHash: hashCode("feature\n"),
          code: "feature\n",
          packages: [],
          createdAt: "2026-01-01T00:00:00.000Z",
          parentId: null,
        },
      ],
    };

    expect(prMergePreview(testPr({ baseCode: "base\n" }), state, "base\n")).toEqual({
      code: "feature\n",
      conflicts: 0,
      clean: true,
    });
    expect(prMergePreview(testPr(), state, "base\n")).toBeNull();
    expect(
      prMergePreview(testPr({ sourceCommitId: "missing", baseCode: "base\n" }), state, "base\n"),
    ).toBeNull();
  });

  it("rebases a pull request onto the current shared code", () => {
    const head = {
      id: "c_1",
      message: "feature",
      author: "Ada",
      codeHash: hashCode("one\nTWO\nthree\n"),
      code: "one\nTWO\nthree\n",
      packages: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      parentId: null,
    };
    const state = {
      ...createEmptyGitState(),
      branches: {
        ...createEmptyGitState().branches,
        feature: {
          name: "feature",
          headCommitId: head.id,
          updatedAt: head.createdAt,
        },
      },
      commits: [head],
    };
    const current = "one\ntwo\nTHREE\n";
    const pr = testPr({
      baseCode: "one\ntwo\nthree\n",
      baseHash: hashCode("one\ntwo\nthree\n"),
      aiApproved: true,
      aiScore: 92,
      aiReasons: ["looks good"],
      reviewedAt: "2026-01-02T00:00:00.000Z",
    });

    const rebased = rebasePrOntoCode(pr, state, current, (code, parentId) => ({
      id: "c_2",
      message: "rebase",
      author: "Ada",
      codeHash: hashCode(code),
      code,
      packages: [],
      createdAt: "2026-01-03T00:00:00.000Z",
      parentId,
    }));

    expect(rebased.merge).toEqual({ code: "one\nTWO\nTHREE\n", conflicts: 0, clean: true });
    expect(rebased.state.branches.feature?.headCommitId).toBe("c_2");
    expect(rebased.pullRequest.sourceCommitId).toBe("c_2");
    expect(rebased.pullRequest.baseCode).toBe(current);
    expect(rebased.pullRequest.baseHash).toBe(hashCode(current));
    expect(rebased.pullRequest.aiApproved).toBe(false);
    expect(rebased.pullRequest.reviewedAt).toBeUndefined();
    expect(rebased.state.commits[0]?.code).toBe("one\nTWO\nTHREE\n");
  });

  it("keeps a pull request unchanged when the rebase has conflicts", () => {
    const head = {
      id: "c_1",
      message: "feature",
      author: "Ada",
      codeHash: hashCode("one\nFEATURE\nthree\n"),
      code: "one\nFEATURE\nthree\n",
      packages: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      parentId: null,
    };
    const state = { ...createEmptyGitState(), commits: [head] };
    const pr = testPr({ baseCode: "one\ntwo\nthree\n" });

    const rebased = rebasePrOntoCode(pr, state, "one\nSHARED\nthree\n", (code, parentId) => ({
      id: "c_2",
      message: "rebase",
      author: "Ada",
      codeHash: hashCode(code),
      code,
      packages: [],
      createdAt: "2026-01-03T00:00:00.000Z",
      parentId,
    }));

    expect(rebased.merge.clean).toBe(false);
    expect(rebased.merge.conflicts).toBe(1);
    expect(rebased.state).toBe(state);
    expect(rebased.pullRequest).toBe(pr);
  });

  it("deletes branches without deleting commits or main", () => {
    const commit = {
      id: "c_1",
      message: "feature",
      author: "Ada",
      codeHash: hashCode("feature\n"),
      code: "feature\n",
      packages: [],
      createdAt: "2026-01-01T00:00:00.000Z",
      parentId: null,
    };
    const state = {
      ...createEmptyGitState(),
      branches: {
        main: {
          name: "main",
          headCommitId: null,
          updatedAt: "1970-01-01T00:00:00.000Z",
        },
        feature: {
          name: "feature",
          headCommitId: "c_1",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      },
      commits: [commit],
    };

    const pruned = withBranchDeleted(state, "feature");

    expect(pruned.branches.feature).toBeUndefined();
    expect(pruned.branches.main).toBeDefined();
    expect(pruned.commits).toEqual([commit]);

    const protectedState = withBranchDeleted(state, "main");
    expect(protectedState.branches.main).toBeDefined();
    expect(protectedState.branches.feature).toBeDefined();
    expect(protectedState.commits).toEqual([commit]);
  });
});

describe("git state validation", () => {
  function testNotification(kind: string) {
    return {
      id: "n_1",
      at: "2026-01-01T00:00:00.000Z",
      actorId: "u_1",
      actorName: "Ada",
      kind,
      message: "branch update",
    };
  }

  it("accepts optional baseCode and branch notifications", () => {
    const state = {
      ...createEmptyGitState(),
      pullRequests: [testPr({ baseCode: "base\n" })],
      notifications: [testNotification("branch")],
    };

    expect(isGitState(state)).toBe(true);
  });

  it("rejects invalid baseCode and notification kinds", () => {
    const state = {
      ...createEmptyGitState(),
      pullRequests: [testPr()],
      notifications: [testNotification("commit")],
    };

    expect(isGitState(state)).toBe(true);
    expect(isGitState({ ...state, pullRequests: [{ ...testPr(), baseCode: 42 }] })).toBe(false);
    expect(isGitState({ ...state, notifications: [testNotification("unknown")] })).toBe(false);
  });
});
