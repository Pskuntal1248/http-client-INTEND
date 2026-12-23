import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
type Status = {
  active: boolean;
  head: string;
  branch: string;
  changes: string[];
  notice: string;
  outcome?: string;
};
type Review = {
  recoveryJournal?: unknown;
  stagedDiff?: string;
  unstagedDiff?: string;
  discardedFiles?: {
    path: string;
    state: string;
    workingContent?: string;
    workingMissing?: boolean;
  }[];
  diff?: string;
  workspace?: string;
  ticket: string;
  action: string;
  branch: string;
  head: string;
  target: string;
  expiresAt: number;
  paths: string[];
  notice: string;
  author: string;
  email: string;
  message: string;
};
export function GitMerge({ rootId, branch }: { rootId: string; branch: string }) {
  const [state, setState] = useState<Status | null>(null),
    [review, setReview] = useState<Review | null>(null),
    [target, setTarget] = useState(''),
    [author, setAuthor] = useState(''),
    [email, setEmail] = useState(''),
    [message, setMessage] = useState('Merge reviewed collection'),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setState(null);
    setReview(null);
    return () => {
      generation.current++;
    };
  }, [rootId, branch]);
  const invalidate = () => setReview(null);
  async function refresh() {
    const g = generation.current;
    setBusy(true);
    setReview(null);
    try {
      const s = await command<Status>('git_merge_status', { rootId });
      if (g === generation.current) setState(s);
    } catch (e) {
      if (g === generation.current) setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function prepare(action: string) {
    const g = generation.current;
    setBusy(true);
    setReview(null);
    try {
      const r = await command<Review>('git_merge_review', {
        rootId,
        action,
        target,
        author,
        email,
        message,
      });
      if (g === generation.current) setReview(r);
    } catch (e) {
      if (g === generation.current) setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!review) return;
    const g = generation.current;
    setBusy(true);
    try {
      const s = await command<Status>('git_merge_apply', { rootId, ticket: review.ticket });
      if (g === generation.current) {
        setState(s);
        setReview(null);
        setNotice(s.outcome || 'Inspect refreshed state');
      }
    } catch (e) {
      if (g === generation.current) {
        setReview(null);
        setNotice(
          String(e) +
            ' Inspect local repository before retrying; a failed write can leave partial state.',
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="git-merge">
      <summary>Reviewed local merge lifecycle</summary>
      <p>
        Dedicated exact-owned collection repositories only, no unrelated tracked/untracked/ignored
        files, custom drivers or filters. Start requires clean state; finish/abort only for merges
        started in this session or explicitly resumed from a matching local journal after exact
        current-state review. External merges are never automatically adopted. No remote, automatic
        commit, retry, or active INTEND workspace/environment/credential change. Local file contents
        may be private. Resolve workspace/request JSON conflicts separately below, then reconcile
        mirrors before finishing.
      </p>
      <button disabled={busy} onClick={refresh}>
        Refresh merge state
      </button>
      {state && (
        <>
          <p>
            Branch {state.branch}, HEAD {state.head}.{' '}
            {state.active ? 'Merge in progress' : 'No merge in progress'}.
          </p>
          <pre style={{ maxHeight: 120, overflow: 'auto' }}>
            {state.changes.join('\n') || 'Clean tracked state'}
          </pre>
          <label>
            Merge local target branch
            <input
              aria-label="Merge local target branch"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            Merge author name
            <input
              aria-label="Merge author name"
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            Merge author email
            <input
              aria-label="Merge author email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            Merge commit message
            <input
              aria-label="Merge commit message"
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                invalidate();
              }}
            />
          </label>
          <button
            disabled={busy || state.active || !target || !author || !email}
            onClick={() => prepare('start')}
          >
            Review merge start
          </button>
          <button disabled={busy || !state.active} onClick={() => prepare('resume')}>
            Review journal-matching merge recovery
          </button>
          <button disabled={busy || !state.active} onClick={() => prepare('reconcile')}>
            Review canonical mirror reconciliation
          </button>
          <button
            disabled={busy || !state.active || !author || !email}
            onClick={() => prepare('finish')}
          >
            Review merge finish
          </button>
          <button disabled={busy || !state.active} onClick={() => prepare('abort')}>
            Review discard and abort merge
          </button>
        </>
      )}
      {review && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-label="Review exact local merge operation"
        >
          <div className="modal" style={{ maxHeight: '90vh', overflow: 'auto' }}>
            <h2>Review local merge {review.action}</h2>
            <p>{review.notice}</p>
            <p>
              Branch {review.branch}, HEAD {review.head}. Exact target{' '}
              {review.target || 'current merge state'}. Two-minute one-use review; changes
              invalidate approval.
            </p>
            {['start', 'finish'].includes(review.action) && (
              <p>
                Author: {review.author} &lt;{review.email}&gt;. Commit message: {review.message}.
                Start does not commit; finish has a separate review.
              </p>
            )}
            {['abort', 'resume'].includes(review.action) && (
              <>
                <h3>
                  {review.action === 'resume'
                    ? 'Current tracked merge content (nothing discarded by resume)'
                    : 'Tracked changes that will be discarded'}
                </h3>
                <p>
                  Each changed tracked path and its current working content is below. Resume changes
                  session ownership only;abort discards these contents. Staged and unstaged diffs
                  are separate. Unmerged content can include conflict markers. These local values
                  may be private.
                </p>
                {review.discardedFiles?.length === 0 && (
                  <p>Verified no changed tracked files in this reviewed state.</p>
                )}
                <label>
                  {review.action === 'resume'
                    ? 'Current staged changes (not discarded)'
                    : 'Staged changes to discard'}
                  <textarea
                    readOnly
                    aria-label={
                      review.action === 'resume'
                        ? 'Current staged merge changes'
                        : 'Staged merge changes to discard'
                    }
                    style={{ width: '100%', minHeight: 160 }}
                    value={review.stagedDiff || 'Verified no staged diff in this reviewed state.'}
                  />
                </label>
                <label>
                  {review.action === 'resume'
                    ? 'Current unstaged changes (not discarded)'
                    : 'Unstaged changes to discard'}
                  <textarea
                    readOnly
                    aria-label={
                      review.action === 'resume'
                        ? 'Current unstaged merge changes'
                        : 'Unstaged merge changes to discard'
                    }
                    style={{ width: '100%', minHeight: 160 }}
                    value={
                      review.unstagedDiff || 'Verified no unstaged diff in this reviewed state.'
                    }
                  />
                </label>
                {review.discardedFiles?.map((f) => (
                  <details key={f.path}>
                    <summary>
                      {f.state} {f.path} -{' '}
                      {review.action === 'resume'
                        ? 'current working content,not discarded'
                        : 'current working content to discard'}
                    </summary>
                    {f.workingMissing ? (
                      <p>Currently missing from working tree.</p>
                    ) : (
                      <textarea
                        readOnly
                        aria-label={'Discarded working file ' + f.path}
                        style={{ width: '100%', minHeight: 180 }}
                        value={f.workingContent || ''}
                      />
                    )}
                  </details>
                ))}
              </>
            )}
            {review.recoveryJournal !== undefined && (
              <label>
                Exact local recovery journal
                <textarea
                  readOnly
                  aria-label="Exact merge recovery journal"
                  style={{ width: '100%', minHeight: 140 }}
                  value={JSON.stringify(review.recoveryJournal, null, 2)}
                />
              </label>
            )}
            {review.diff !== undefined && (
              <label>
                Exact staged merge diff
                <textarea
                  readOnly
                  aria-label="Exact staged merge diff"
                  style={{ width: '100%', minHeight: 220 }}
                  value={review.diff}
                />
              </label>
            )}
            {review.workspace && (
              <label>
                Authoritative workspace JSON
                <textarea
                  readOnly
                  aria-label="Authoritative merge workspace"
                  style={{ width: '100%', minHeight: 240 }}
                  value={review.workspace}
                />
              </label>
            )}
            <pre style={{ maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap' }}>
              {review.paths.join('\n') ||
                (review.action === 'finish'
                  ? 'Verified no changed tracked paths in this reviewed state.'
                  : review.action === 'abort'
                    ? 'Verified no changed tracked paths in this reviewed state.'
                    : 'No canonical rewrite paths differ in this reviewed state.')}
            </pre>
            <button disabled={busy} onClick={apply}>
              Confirm reviewed merge operation
            </button>
            <button disabled={busy} onClick={() => setReview(null)}>
              Cancel merge review
            </button>
          </div>
        </div>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
