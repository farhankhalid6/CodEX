import {
  GIT_BRANCH_MAIN,
  GIT_BRANCH_MAX_CHARS,
  GIT_DIFF_MAX_LINES,
  GIT_MAX_COMMITS,
  GIT_MAX_NOTIFICATIONS,
  GIT_MAX_PRS,
  GIT_PR_STATUSES,
} from "./constants.js";

export type GitPrStatus = (typeof GIT_PR_STATUSES)[number];

export type GitNotificationKind = "commit" | "push" | "pr" | "review" | "merge";

export interface GitDiffSummary {
  added: number;
  removed: number;
  diff: string;
}

export interface GitCommit {
  id: string;
  message: string;
  author: string;
  codeHash: string;
  packages: string[];
  createdAt: string;
  parentId: string | null;
  code?: string;
}

export interface GitBranch {
  name: string;
  headCommitId: string | null;
  updatedAt: string;
}

export interface GitPullRequest {
  id: string;
  title: string;
  author: string;
  sourceBranch: string;
  sourceCommitId: string;
  baseBranch: string;
  baseHash: string;
  status: GitPrStatus;
  aiApproved: boolean;
  aiScore: number | null;
  aiReasons: string[];
  createdAt: string;
  reviewedAt?: string;
  mergedAt?: string;
}

export interface GitNotification {
  id: string;
  at: string;
  actorId: string;
  actorName: string;
  kind: GitNotificationKind;
  message: string;
}

export interface GitState {
  version: 1;
  branches: Record<string, GitBranch>;
  commits: GitCommit[];
  pullRequests: GitPullRequest[];
  notifications: GitNotification[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isGitCommit(value: unknown): value is GitCommit {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.message === "string" &&
    typeof value.author === "string" &&
    typeof value.codeHash === "string" &&
    isStringArray(value.packages) &&
    typeof value.createdAt === "string" &&
    (value.parentId === null || typeof value.parentId === "string") &&
    (value.code === undefined || typeof value.code === "string")
  );
}

function isGitBranch(value: unknown): value is GitBranch {
  if (!isRecord(value)) return false;
  return (
    typeof value.name === "string" &&
    (value.headCommitId === null || typeof value.headCommitId === "string") &&
    typeof value.updatedAt === "string"
  );
}

function isGitPullRequest(value: unknown): value is GitPullRequest {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.author === "string" &&
    typeof value.sourceBranch === "string" &&
    typeof value.sourceCommitId === "string" &&
    typeof value.baseBranch === "string" &&
    typeof value.baseHash === "string" &&
    GIT_PR_STATUSES.includes(value.status as GitPrStatus) &&
    typeof value.aiApproved === "boolean" &&
    (value.aiScore === null || typeof value.aiScore === "number") &&
    isStringArray(value.aiReasons) &&
    typeof value.createdAt === "string" &&
    (value.reviewedAt === undefined || typeof value.reviewedAt === "string") &&
    (value.mergedAt === undefined || typeof value.mergedAt === "string")
  );
}

function isGitNotification(value: unknown): value is GitNotification {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.at === "string" &&
    typeof value.actorId === "string" &&
    typeof value.actorName === "string" &&
    ["commit", "push", "pr", "review", "merge"].includes(value.kind as string) &&
    typeof value.message === "string"
  );
}

export function isGitState(value: unknown): value is GitState {
  if (!isRecord(value) || value.version !== 1) return false;
  if (!isRecord(value.branches)) return false;
  if (!Array.isArray(value.commits)) return false;
  if (!Array.isArray(value.pullRequests)) return false;
  if (!Array.isArray(value.notifications)) return false;

  return (
    Object.values(value.branches).every(isGitBranch) &&
    value.commits.every(isGitCommit) &&
    value.pullRequests.every(isGitPullRequest) &&
    value.notifications.every(isGitNotification)
  );
}

export function createEmptyGitState(): GitState {
  return {
    version: 1,
    branches: {
      [GIT_BRANCH_MAIN]: {
        name: GIT_BRANCH_MAIN,
        headCommitId: null,
        updatedAt: "1970-01-01T00:00:00.000Z",
      },
    },
    commits: [],
    pullRequests: [],
    notifications: [],
  };
}

export function hashCode(code: string): string {
  let hash = 2166136261;
  for (let index = 0; index < code.length; index += 1) {
    hash ^= code.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function makeCommitId(seed: string): string {
  return `c_${hashCode(`commit:${seed}`)}`;
}

export function makePrId(seed: string): string {
  return `pr_${hashCode(`pr:${seed}`)}`;
}

export function makeNotificationId(seed: string): string {
  return `n_${hashCode(`notification:${seed}`)}`;
}

export function normalizeBranchName(value: string): string {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, GIT_BRANCH_MAX_CHARS);
  return cleaned || GIT_BRANCH_MAIN;
}

function lcsTable(afterLines: string[], beforeLines: string[]): number[][] {
  const table = Array.from({ length: afterLines.length + 1 }, () =>
    Array.from({ length: beforeLines.length + 1 }, () => 0),
  );

  for (let i = afterLines.length - 1; i >= 0; i -= 1) {
    for (let j = beforeLines.length - 1; j >= 0; j -= 1) {
      table[i]![j] =
        afterLines[i] === beforeLines[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  return table;
}

export function lineDiff(before: string, after: string): GitDiffSummary {
  const beforeLines = before.length === 0 ? [] : before.split("\n");
  const afterLines = after.length === 0 ? [] : after.split("\n");

  let start = 0;
  while (start < beforeLines.length && start < afterLines.length) {
    if (beforeLines[start] !== afterLines[start]) break;
    start += 1;
  }

  let beforeEnd = beforeLines.length - 1;
  let afterEnd = afterLines.length - 1;
  while (beforeEnd >= start && afterEnd >= start) {
    if (beforeLines[beforeEnd] !== afterLines[afterEnd]) break;
    beforeEnd -= 1;
    afterEnd -= 1;
  }

  const beforeMiddle = beforeLines.slice(start, beforeEnd + 1);
  const afterMiddle = afterLines.slice(start, afterEnd + 1);
  const removed: string[] = [];
  const added: string[] = [];

  if ((beforeMiddle.length + 1) * (afterMiddle.length + 1) > 250_000) {
    removed.push(...beforeMiddle);
    added.push(...afterMiddle);
  } else {
    const table = lcsTable(afterMiddle, beforeMiddle);
    let i = 0;
    let j = 0;

    while (i < afterMiddle.length && j < beforeMiddle.length) {
      if (afterMiddle[i] === beforeMiddle[j]) {
        i += 1;
        j += 1;
      } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
        added.push(afterMiddle[i]!);
        i += 1;
      } else {
        removed.push(beforeMiddle[j]!);
        j += 1;
      }
    }

    while (i < afterMiddle.length) {
      added.push(afterMiddle[i]!);
      i += 1;
    }
    while (j < beforeMiddle.length) {
      removed.push(beforeMiddle[j]!);
      j += 1;
    }
  }

  const rows = [...removed.map((line) => `-${line}`), ...added.map((line) => `+${line}`)];
  const diff = rows.length === 0 ? "" : rows.slice(0, GIT_DIFF_MAX_LINES).join("\n");
  const truncated =
    rows.length > GIT_DIFF_MAX_LINES ? `\n… ${rows.length - GIT_DIFF_MAX_LINES} more line(s)` : "";

  return { added: added.length, removed: removed.length, diff: diff + truncated };
}

export function canMergePr(pr: GitPullRequest, currentCodeHash: string): boolean {
  return (
    pr.status === "open" &&
    pr.aiApproved === true &&
    pr.baseHash.length > 0 &&
    pr.baseHash === currentCodeHash
  );
}

export function withCommit(state: GitState, commit: GitCommit): GitState {
  return {
    ...state,
    commits: [commit, ...state.commits.filter((item) => item.id !== commit.id)].slice(
      0,
      GIT_MAX_COMMITS,
    ),
  };
}

export function withBranch(state: GitState, branch: GitBranch): GitState {
  return {
    ...state,
    branches: { ...state.branches, [branch.name]: branch },
  };
}

export function withPullRequest(state: GitState, pullRequest: GitPullRequest): GitState {
  return {
    ...state,
    pullRequests: [
      pullRequest,
      ...state.pullRequests.filter((item) => item.id !== pullRequest.id),
    ].slice(0, GIT_MAX_PRS),
  };
}

export function withNotification(state: GitState, notification: GitNotification): GitState {
  return {
    ...state,
    notifications: [notification, ...state.notifications].slice(0, GIT_MAX_NOTIFICATIONS),
  };
}

export function summarizeGitState(state: GitState) {
  return {
    branches: Object.keys(state.branches).length,
    commits: state.commits.length,
    openPrs: state.pullRequests.filter((pr) => pr.status === "open").length,
    notifications: state.notifications.length,
    mainCommitId: state.branches[GIT_BRANCH_MAIN]?.headCommitId ?? null,
  };
}
