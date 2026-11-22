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

export type GitNotificationKind = "commit" | "push" | "pr" | "review" | "merge" | "branch";

const GIT_NOTIFICATION_KINDS: GitNotificationKind[] = [
  "commit",
  "push",
  "pr",
  "review",
  "merge",
  "branch",
];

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
  branch?: string;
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
  baseCode?: string;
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
    (value.branch === undefined || typeof value.branch === "string") &&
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
    (value.baseCode === undefined || typeof value.baseCode === "string") &&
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
    GIT_NOTIFICATION_KINDS.includes(value.kind as GitNotificationKind) &&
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

export interface ThreeWayMergeResult {
  code: string;
  conflicts: number;
  clean: boolean;
}

interface MergeHunk {
  start: number;
  end: number;
  lines: string[];
}

interface SideHunk extends MergeHunk {
  side: "current" | "incoming";
}

const MERGE_DIFF_CELL_LIMIT = 250_000;

function mergeLines(code: string): string[] {
  return code.length === 0 ? [] : code.split("\n");
}

function changedHunks(base: string[], target: string[]): MergeHunk[] {
  let prefix = 0;
  while (prefix < base.length && prefix < target.length && base[prefix] === target[prefix]) {
    prefix += 1;
  }

  let baseEnd = base.length - 1;
  let targetEnd = target.length - 1;
  while (baseEnd >= prefix && targetEnd >= prefix && base[baseEnd] === target[targetEnd]) {
    baseEnd -= 1;
    targetEnd -= 1;
  }

  const baseMiddle = base.slice(prefix, baseEnd + 1);
  const targetMiddle = target.slice(prefix, targetEnd + 1);
  if (baseMiddle.length === 0 && targetMiddle.length === 0) return [];

  if ((baseMiddle.length + 1) * (targetMiddle.length + 1) > MERGE_DIFF_CELL_LIMIT) {
    return [{ start: prefix, end: baseEnd + 1, lines: targetMiddle }];
  }

  const table = lcsTable(targetMiddle, baseMiddle);
  const hunks: MergeHunk[] = [];
  let hunk: MergeHunk | null = null;
  let i = 0;
  let j = 0;

  const flush = () => {
    if (hunk) {
      hunks.push(hunk);
      hunk = null;
    }
  };
  const ensure = () => {
    if (!hunk) hunk = { start: prefix + j, end: prefix + j, lines: [] };
  };

  while (i < targetMiddle.length && j < baseMiddle.length) {
    if (targetMiddle[i] === baseMiddle[j]) {
      flush();
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      ensure();
      hunk!.lines.push(targetMiddle[i]!);
      i += 1;
    } else {
      ensure();
      j += 1;
      hunk!.end = prefix + j;
    }
  }
  while (i < targetMiddle.length) {
    ensure();
    hunk!.lines.push(targetMiddle[i]!);
    i += 1;
  }
  while (j < baseMiddle.length) {
    ensure();
    j += 1;
    hunk!.end = prefix + j;
  }
  flush();

  return hunks;
}

function renderMergeSide(base: string[], start: number, end: number, hunks: MergeHunk[]): string[] {
  const lines: string[] = [];
  let cursor = start;
  for (const hunk of hunks) {
    if (hunk.start > end || hunk.end < cursor || (hunk.end === cursor && hunk.start < cursor)) {
      continue;
    }
    lines.push(...base.slice(cursor, hunk.start));
    lines.push(...hunk.lines);
    cursor = hunk.end;
  }
  lines.push(...base.slice(cursor, end));
  return lines;
}

export function mergeThreeWay(
  base: string,
  current: string,
  incoming: string,
): ThreeWayMergeResult {
  if (current === incoming) return { code: current, conflicts: 0, clean: true };
  if (current === base) return { code: incoming, conflicts: 0, clean: true };
  if (incoming === base) return { code: current, conflicts: 0, clean: true };

  const baseLines = mergeLines(base);
  const hunks: SideHunk[] = [
    ...changedHunks(baseLines, mergeLines(current)).map((hunk): SideHunk => ({
      ...hunk,
      side: "current",
    })),
    ...changedHunks(baseLines, mergeLines(incoming)).map((hunk): SideHunk => ({
      ...hunk,
      side: "incoming",
    })),
  ].sort(
    (a, b) =>
      a.start - b.start || a.end - b.end || (a.side === b.side ? 0 : a.side === "current" ? -1 : 1),
  );

  const output: string[] = [];
  let cursor = 0;
  let conflicts = 0;
  let index = 0;

  while (index < hunks.length) {
    const cluster: SideHunk[] = [hunks[index]!];
    let clusterEnd = hunks[index]!.end;
    index += 1;
    while (index < hunks.length && hunks[index]!.start < clusterEnd) {
      cluster.push(hunks[index]!);
      clusterEnd = Math.max(clusterEnd, hunks[index]!.end);
      index += 1;
    }

    const clusterStart = cluster[0]!.start;
    output.push(...baseLines.slice(cursor, clusterStart));

    const currentParts = cluster.filter((hunk) => hunk.side === "current");
    const incomingParts = cluster.filter((hunk) => hunk.side === "incoming");
    if (currentParts.length === 0 || incomingParts.length === 0) {
      output.push(
        ...renderMergeSide(
          baseLines,
          clusterStart,
          clusterEnd,
          currentParts.length > 0 ? currentParts : incomingParts,
        ),
      );
    } else {
      const currentLines = renderMergeSide(baseLines, clusterStart, clusterEnd, currentParts);
      const incomingLines = renderMergeSide(baseLines, clusterStart, clusterEnd, incomingParts);
      if (
        currentLines.length === incomingLines.length &&
        currentLines.every((line, at) => line === incomingLines[at])
      ) {
        output.push(...currentLines);
      } else {
        output.push(
          "<<<<<<< shared",
          ...currentLines,
          "=======",
          ...incomingLines,
          ">>>>>>> incoming",
        );
        conflicts += 1;
      }
    }
    cursor = clusterEnd;
  }
  output.push(...baseLines.slice(cursor));

  return { code: output.join("\n"), conflicts, clean: conflicts === 0 };
}

export function prBaseChanged(pr: GitPullRequest, currentCode: string): boolean {
  if (pr.baseCode !== undefined) return pr.baseCode !== currentCode;
  return pr.baseHash !== hashCode(currentCode);
}

export function prMergePreview(
  pr: GitPullRequest,
  state: GitState,
  currentCode: string,
): ThreeWayMergeResult | null {
  const head = state.commits.find((commit) => commit.id === pr.sourceCommitId);
  if (!head || typeof head.code !== "string" || typeof pr.baseCode !== "string") return null;
  return mergeThreeWay(pr.baseCode, currentCode, head.code);
}

export function refreshPrBase(pr: GitPullRequest, currentCode: string): GitPullRequest {
  return {
    ...pr,
    baseCode: currentCode,
    baseHash: hashCode(currentCode),
    status: "open",
    aiApproved: false,
    aiScore: null,
    aiReasons: [],
    reviewedAt: undefined,
  };
}

export function updatePrHead(pr: GitPullRequest, headCommitId: string): GitPullRequest {
  return {
    ...pr,
    sourceCommitId: headCommitId,
    aiApproved: false,
    aiScore: null,
    aiReasons: [],
    reviewedAt: undefined,
  };
}

export function withBranchDeleted(state: GitState, branchName: string): GitState {
  if (branchName === GIT_BRANCH_MAIN || normalizeBranchName(branchName) === GIT_BRANCH_MAIN) {
    return state;
  }
  if (!Object.prototype.hasOwnProperty.call(state.branches, branchName)) return state;
  const branches = { ...state.branches };
  delete branches[branchName];
  return { ...state, branches };
}

export interface GitCherryPick {
  state: GitState;
  commit: GitCommit;
}

export function cherryPickCommit(
  state: GitState,
  source: GitCommit,
  branchName: string,
  parentId: string | null,
  makeCommit: (code: string, parentId: string | null) => GitCommit,
): GitCherryPick | null {
  if (typeof source.code !== "string") return null;

  const commit = makeCommit(source.code, parentId);
  const next = withCommit(state, commit);
  return { state: next, commit };
}

export interface GitPrRebase {
  state: GitState;
  pullRequest: GitPullRequest;
  merge: ThreeWayMergeResult;
}

export function rebasePrOntoCode(
  pr: GitPullRequest,
  state: GitState,
  currentCode: string,
  makeCommit: (code: string, parentId: string) => GitCommit,
): GitPrRebase {
  const head = state.commits.find((commit) => commit.id === pr.sourceCommitId);
  if (!head || typeof head.code !== "string" || typeof pr.baseCode !== "string") {
    return { state, pullRequest: pr, merge: { code: "", conflicts: 0, clean: false } };
  }

  const merge = mergeThreeWay(pr.baseCode, currentCode, head.code);
  if (!merge.clean) return { state, pullRequest: pr, merge };

  const commit = makeCommit(merge.code, pr.sourceCommitId);
  let next = withCommit(state, commit);
  next = withBranch(next, {
    name: pr.sourceBranch,
    headCommitId: commit.id,
    updatedAt: commit.createdAt,
  });
  const pullRequest = updatePrHead(refreshPrBase(pr, currentCode), commit.id);
  next = withPullRequest(next, pullRequest);

  return { state: next, pullRequest, merge };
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
