"use client";

import { useState } from "react";
import {
  GIT_BRANCH_MAIN,
  canMergePr,
  hashCode,
  lineDiff,
  normalizeBranchName,
  prBaseChanged,
  prMergePreview,
  type GitPullRequest,
  type GitState,
} from "@codex/shared";
import {
  IconCheck,
  IconCopy,
  IconHistory,
  IconLock,
  IconSparkles,
  IconTrash,
} from "@/components/icons";

interface Props {
  gitState: GitState;
  mode: "shared" | "draft";
  onModeChange: (mode: "shared" | "draft") => void;
  canEdit: boolean;
  draftCode: string;
  sharedCode: string;
  currentBranch: string;
  currentCommitId: string | null;
  hasPendingCommit: boolean;
  busy: string | null;
  error: string | null;
  onBranchChange: (branch: string) => void;
  onCheckout: (branch: string) => void;
  onDeleteBranch: (branch: string) => void;
  onPull: () => void;
  onCommit: (message: string) => void;
  onPush: () => void;
  onCherryPick: (commitId: string) => void;
  onOpenPr: (title: string) => void;
  onUpdatePrBase: (prId: string) => void;
  onResolvePr: (prId: string, code: string) => void;
  onReviewPr: (prId: string) => void;
  onMergePr: (prId: string) => void;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function shortId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 8)}…` : value;
}

function aiLabel(pr: GitPullRequest): string {
  if (pr.status === "merged") return "Merged";
  if (pr.reviewedAt && pr.aiApproved) return `AI approved · ${pr.aiScore ?? 0}`;
  if (pr.reviewedAt) return "AI rejected";
  return "AI review pending";
}

function hasConflictMarkers(code: string): boolean {
  return /^(<<<<<<<|=======|>>>>>>>)/m.test(code);
}

export function GitPanel({
  gitState,
  mode,
  onModeChange,
  canEdit,
  draftCode,
  sharedCode,
  currentBranch,
  currentCommitId,
  hasPendingCommit,
  busy,
  error,
  onBranchChange,
  onCheckout,
  onDeleteBranch,
  onPull,
  onCommit,
  onPush,
  onCherryPick,
  onOpenPr,
  onUpdatePrBase,
  onResolvePr,
  onReviewPr,
  onMergePr,
}: Props) {
  const [commitMessage, setCommitMessage] = useState("");
  const [prTitle, setPrTitle] = useState("");
  const [resolutions, setResolutions] = useState<Record<string, string>>({});

  const diff = lineDiff(sharedCode, draftCode);
  const branchNames = Object.keys(gitState.branches).sort();
  const targetBranch = normalizeBranchName(currentBranch);
  const branch = gitState.branches[targetBranch];
  const headCommit = branch?.headCommitId
    ? (gitState.commits.find((commit) => commit.id === branch.headCommitId) ?? null)
    : null;
  const clean = headCommit
    ? headCommit.codeHash === hashCode(draftCode)
    : hashCode(draftCode) === hashCode(sharedCode);
  const openPrs = gitState.pullRequests.filter((pr) => pr.status === "open");
  const branchInUse = openPrs.some(
    (pr) => pr.sourceBranch === targetBranch || pr.baseBranch === targetBranch,
  );
  const canPull = canEdit && mode === "draft" && draftCode !== sharedCode && !busy;
  const canCommit =
    canEdit &&
    mode === "draft" &&
    commitMessage.trim().length > 0 &&
    draftCode.trim().length > 0 &&
    !busy;
  const canPush = canEdit && Boolean(branch) && hasPendingCommit && !busy;
  const canOpenPr =
    canEdit &&
    targetBranch !== GIT_BRANCH_MAIN &&
    Boolean(branch?.headCommitId) &&
    prTitle.trim().length > 0 &&
    !busy;

  return (
    <div className="flex flex-col gap-4 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <IconHistory width={15} height={15} className="text-accent" />
            Git workflow
          </h2>
          <p className="mt-0.5 text-[11px] text-muted">
            Private drafts, published branches, reviewed merges.
          </p>
        </div>
        {!canEdit ? <IconLock width={14} height={14} className="text-muted" /> : null}
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-lg border border-line bg-panel p-1">
        <button
          type="button"
          className="btn btn-ghost h-8 text-[11px] data-[active=true]:bg-panel2 data-[active=true]:text-fg"
          data-active={mode === "draft"}
          onClick={() => onModeChange("draft")}
          disabled={!canEdit}
        >
          Draft
        </button>
        <button
          type="button"
          className="btn btn-ghost h-8 text-[11px] data-[active=true]:bg-panel2 data-[active=true]:text-fg"
          data-active={mode === "shared"}
          onClick={() => onModeChange("shared")}
        >
          Shared
        </button>
      </div>

      <p className="rounded-lg border border-line bg-panel2/40 px-2.5 py-2 text-[10.5px] leading-relaxed text-muted">
        {mode === "draft"
          ? "Draft code stays in this browser until you push. Nothing here is sent to the realtime room."
          : "Shared code is the live document everyone in the room sees. Commit and push require draft mode."}
      </p>

      {busy ? (
        <div className="rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-2 text-[11px] text-accent">
          {busy}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-[11px] leading-relaxed text-danger">
          {error}
        </div>
      ) : null}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold">Working tree</h3>
          <span
            className={`chip ${clean ? "border-success/30 text-success" : "border-warning/30 text-warning"}`}
          >
            {clean ? "Clean" : "Modified"}
          </span>
        </div>

        <div className="flex gap-3 text-[11px]">
          <span className="text-success">+{diff.added} added</span>
          <span className="text-danger">−{diff.removed} removed</span>
          <span className="text-muted">branch: {targetBranch}</span>
        </div>

        {diff.diff ? (
          <pre className="max-h-32 overflow-auto rounded-lg border border-line bg-bg p-2 font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap">
            {diff.diff}
          </pre>
        ) : (
          <p className="rounded-lg border border-line bg-panel px-2.5 py-2 text-[10.5px] text-muted">
            Local draft matches the shared code.
          </p>
        )}

        <button
          type="button"
          className="btn btn-ghost w-full text-[11px]"
          onClick={onPull}
          disabled={!canPull}
          title="Copy the live shared code into your private draft"
        >
          Pull shared code
        </button>
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Commit</h3>
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Message
          <input
            className="input text-[12px]"
            value={commitMessage}
            onChange={(event) => setCommitMessage(event.target.value)}
            maxLength={160}
            placeholder="Describe this change"
            disabled={!canEdit || mode !== "draft" || Boolean(busy)}
          />
        </label>
        <button
          type="button"
          className="btn btn-primary w-full text-[11px]"
          onClick={() => {
            onCommit(commitMessage);
            setCommitMessage("");
          }}
          disabled={!canCommit}
        >
          Commit to draft
        </button>
        <p className="text-[10px] leading-relaxed text-muted">
          A commit records a private snapshot. It is not published until you push.
        </p>
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Branch</h3>
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Name
          <input
            className="input text-[12px]"
            list="codex-git-branches"
            value={currentBranch}
            onChange={(event) => onBranchChange(event.target.value)}
            maxLength={48}
            placeholder="feature-branch"
            disabled={!canEdit || Boolean(busy)}
          />
          <datalist id="codex-git-branches">
            {branchNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <div className="flex flex-wrap gap-1">
          {branchNames.map((name) => (
            <button
              key={name}
              type="button"
              className={`chip text-[10px] ${name === targetBranch ? "border-accent/50 text-accent" : ""}`}
              onClick={() => onCheckout(name)}
              disabled={!canEdit || Boolean(busy)}
              title={`Checkout ${name}`}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className="btn btn-ghost flex-1 text-[10.5px]"
            onClick={() => onCheckout(targetBranch)}
            disabled={!canEdit || !branch || Boolean(busy)}
            title="Load this branch into your draft"
          >
            Checkout
          </button>
          <button
            type="button"
            className="btn btn-ghost flex-1 text-[10.5px]"
            onClick={() => onDeleteBranch(targetBranch)}
            disabled={
              !canEdit ||
              !branch ||
              targetBranch === GIT_BRANCH_MAIN ||
              branchInUse ||
              Boolean(busy)
            }
            title={
              branchInUse
                ? "Branch is used by an open pull request"
                : "Delete this branch; commit history is kept"
            }
          >
            <IconTrash width={12} height={12} />
            Delete
          </button>
        </div>
        <button
          type="button"
          className="btn btn-soft w-full text-[11px]"
          onClick={onPush}
          disabled={!canPush}
        >
          Push to {targetBranch}
        </button>
        <p className="text-[10px] leading-relaxed text-muted">
          Checkout loads a branch into your draft. Push publishes the committed code; pushing main
          publishes directly. Open pull requests keep their branches.
        </p>
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Pull request</h3>
        <label className="flex flex-col gap-1 text-[11px] text-muted">
          Title
          <input
            className="input text-[12px]"
            value={prTitle}
            onChange={(event) => setPrTitle(event.target.value)}
            maxLength={160}
            placeholder="Review this change"
            disabled={!canEdit || Boolean(busy)}
          />
        </label>
        <button
          type="button"
          className="btn btn-soft w-full text-[11px]"
          onClick={() => {
            onOpenPr(prTitle);
            setPrTitle("");
          }}
          disabled={!canOpenPr}
        >
          Open PR to main
        </button>
        <p className="rounded-lg border border-line bg-panel2/40 px-2.5 py-2 text-[10px] leading-relaxed text-muted">
          The AI only approves or rejects a merge and explains its reasons. It never writes code or
          edits the shared document.
        </p>
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Open pull requests</h3>
        {openPrs.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-2.5 py-4 text-center text-[10.5px] text-muted">
            No open pull requests.
          </p>
        ) : (
          openPrs.map((pr) => {
            const preview = prMergePreview(pr, gitState, sharedCode);
            const baseChanged = prBaseChanged(pr, sharedCode);
            const conflicted = Boolean(preview && !preview.clean);
            const headCommit = gitState.commits.find((commit) => commit.id === pr.sourceCommitId);
            const canReview = Boolean(headCommit?.code) && !busy && !baseChanged && !conflicted;
            const mergeable = canMergePr(pr, hashCode(sharedCode)) && !conflicted;
            const resolution = resolutions[pr.id] ?? preview?.code ?? "";
            const canResolve =
              canEdit &&
              conflicted &&
              !busy &&
              !hasConflictMarkers(resolution) &&
              resolution.trim().length > 0;

            return (
              <div
                key={pr.id}
                className="space-y-2 rounded-xl border border-line bg-panel px-3 py-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-medium">{pr.title}</p>
                    <p className="mt-0.5 truncate text-[10px] text-muted">
                      {pr.sourceBranch} → {pr.baseBranch} · {shortId(pr.id)}
                    </p>
                  </div>
                  <span
                    className={`chip shrink-0 text-[9.5px] ${
                      pr.aiApproved
                        ? "border-success/30 text-success"
                        : "border-warning/30 text-warning"
                    }`}
                  >
                    {aiLabel(pr)}
                  </span>
                </div>

                {pr.aiReasons.length > 0 ? (
                  <ul className="space-y-1 text-[10px] leading-relaxed text-muted">
                    {pr.aiReasons.map((reason, index) => (
                      <li key={`${pr.id}-reason-${index}`}>• {reason}</li>
                    ))}
                  </ul>
                ) : null}

                {conflicted && preview ? (
                  <div className="space-y-2 rounded-lg border border-warning/30 bg-warning/5 px-2.5 py-2">
                    <p className="text-[10px] text-warning">
                      {preview.conflicts} merge conflict{preview.conflicts === 1 ? "" : "s"} found.
                      Edit the preview below, then publish it as a new commit.
                    </p>
                    <textarea
                      className="input min-h-28 font-mono text-[10px] leading-relaxed"
                      value={resolution}
                      onChange={(event) =>
                        setResolutions((current) => ({ ...current, [pr.id]: event.target.value }))
                      }
                      spellCheck={false}
                      disabled={!canEdit || Boolean(busy)}
                      aria-label={`Resolve conflicts in ${pr.title}`}
                    />
                    <button
                      type="button"
                      className="btn btn-soft w-full text-[10.5px]"
                      onClick={() => onResolvePr(pr.id, resolution)}
                      disabled={!canResolve}
                    >
                      Publish resolution
                    </button>
                    <p className="text-[9.5px] leading-relaxed text-muted">
                      Publishing a resolution resets AI approval. Review again before merging.
                    </p>
                  </div>
                ) : null}

                {baseChanged && !conflicted ? (
                  <p className="text-[10px] text-warning">
                    The shared code changed since this PR opened. Rebase onto shared before
                    reviewing or merging.
                  </p>
                ) : null}

                <div className="flex flex-wrap gap-1">
                  {baseChanged && !conflicted ? (
                    <button
                      type="button"
                      className="btn btn-ghost flex-1 text-[10.5px]"
                      onClick={() => onUpdatePrBase(pr.id)}
                      disabled={!canEdit || !preview || Boolean(busy)}
                      title="Merge the latest shared code into this pull request"
                    >
                      Rebase onto shared
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-ghost flex-1 text-[10.5px]"
                    onClick={() => onReviewPr(pr.id)}
                    disabled={!canReview}
                    title="AI reviews the change but never writes code"
                  >
                    <IconSparkles width={12} height={12} />
                    Review with AI
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary flex-1 text-[10.5px]"
                    onClick={() => onMergePr(pr.id)}
                    disabled={!canEdit || !mergeable || Boolean(busy)}
                    title={
                      conflicted
                        ? "Resolve conflicts before merging"
                        : pr.aiApproved
                          ? "Merge into the shared document"
                          : "AI approval is required before merging"
                    }
                  >
                    <IconCheck width={12} height={12} />
                    Merge
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Notifications</h3>
        {gitState.notifications.length === 0 ? (
          <p className="text-[10.5px] text-muted">No Git activity yet.</p>
        ) : (
          <div className="space-y-1.5">
            {gitState.notifications.slice(0, 8).map((notification) => (
              <div
                key={notification.id}
                className="rounded-lg border border-line bg-panel px-2.5 py-2"
              >
                <p className="text-[10.5px] leading-relaxed">{notification.message}</p>
                <p className="mt-0.5 text-[9.5px] text-muted">
                  {notification.actorName} · {formatDate(notification.at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Commit log</h3>
        {gitState.commits.length === 0 ? (
          <p className="text-[10.5px] text-muted">No commits yet.</p>
        ) : (
          <div className="space-y-1.5">
            {gitState.commits.slice(0, 12).map((commit) => {
              const canCherryPick =
                canEdit &&
                !hasPendingCommit &&
                !busy &&
                typeof commit.code === "string" &&
                commit.id !== currentCommitId;

              return (
                <div key={commit.id} className="rounded-lg border border-line bg-panel px-2.5 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[10.5px] font-medium">{commit.message}</p>
                      <p className="mt-0.5 text-[9.5px] text-muted">
                        {shortId(commit.id)} · {commit.author} · {formatDate(commit.createdAt)}
                        {commit.branch ? ` · ${commit.branch}` : ""}
                        {commit.code ? " · published" : " · local only"}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost shrink-0 px-2 py-1 text-[9.5px]"
                      onClick={() => onCherryPick(commit.id)}
                      disabled={!canCherryPick}
                      title={
                        hasPendingCommit
                          ? "Commit or push the pending branch change first"
                          : "Copy this commit into the current branch"
                      }
                    >
                      <IconCopy width={11} height={11} />
                      Cherry-pick
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <p className="mt-auto border-t border-line pt-3 text-[10px] leading-relaxed text-muted">
        Git metadata is shared with the room, but draft code is only published by push or merge.
      </p>
    </div>
  );
}
