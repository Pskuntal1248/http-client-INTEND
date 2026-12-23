import { useEffect, useState, useRef } from 'react';
import { command } from '../lib/bridge';
import type { Workspace, Environment } from '../types';
type Binding = {
  branch: string;
  head: string;
  environmentId: string;
  available: boolean;
  notice: string;
};
export function BranchEnvironment({
  rootId,
  branch,
  workspace,
  onApply,
  onSnapshot,
}: {
  rootId: string;
  branch: string;
  workspace: Workspace;
  onApply: (id: string) => void;
  onSnapshot: (environment: Environment) => void;
}) {
  const [snapshot, setSnapshot] = useState<{
      ticket: string;
      branch: string;
      head: string;
      environment: Environment;
      current: Environment;
      preservedSecretKeys: string[];
      expiresAt: number;
    } | null>(null),
    [binding, setBinding] = useState<Binding | null>(null),
    [pick, setPick] = useState(''),
    [busy, setBusy] = useState(false),
    [review, setReview] = useState(false),
    [notice, setNotice] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    generation.current++;
    return () => {
      generation.current++;
    };
  }, [rootId, branch, workspace]);
  useEffect(() => {
    setReview(false);
    setSnapshot(null);
  }, [workspace]);
  useEffect(() => {
    setBinding(null);
    setSnapshot(null);
    setReview(false);
    setNotice('');
  }, [rootId, branch]);
  async function action(kind: 'read' | 'bind' | 'resolve') {
    const g = generation.current;
    setBusy(true);
    try {
      const r = await command<Binding>('git_branch_environment', {
        rootId,
        workspace,
        action: kind,
        branch: binding?.branch || '',
        head: binding?.head || '',
        environmentId: pick,
      });
      if (g !== generation.current) return;
      setBinding(r);
      setPick(r.environmentId);
      setReview(false);
      if (kind === 'resolve') {
        onApply(r.environmentId);
        setNotice('Workspace environment selected. Request-specific bindings still override it.');
      } else
        setNotice(
          kind === 'bind'
            ? 'Branch binding saved locally. Active selection unchanged.'
            : 'Current branch binding loaded.',
        );
    } catch (e) {
      if (g !== generation.current) return;
      setBinding(null);
      setReview(false);
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function snapshotReview() {
    const g = generation.current;
    setBusy(true);
    setSnapshot(null);
    try {
      const r = await command<{
        ticket: string;
        branch: string;
        head: string;
        environment: Environment;
        current: Environment;
        preservedSecretKeys: string[];
        expiresAt: number;
      }>('git_environment_snapshot_review', { rootId, workspace, environmentId: pick });
      if (g === generation.current) setSnapshot(r);
    } catch (e) {
      if (g === generation.current) setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function snapshotApply() {
    if (!snapshot) return;
    const g = generation.current;
    setBusy(true);
    try {
      const r = await command<{ environment: Environment }>('git_environment_snapshot_apply', {
        rootId,
        workspace,
        ticket: snapshot.ticket,
      });
      if (g === generation.current) {
        setSnapshot(null);
        onSnapshot(r.environment);
        setNotice(
          'Reviewed branch environment values applied to editor only. Active selection,request bindings and credentials retained. Save separately.',
        );
      }
    } catch (e) {
      setSnapshot(null);
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="branch-environment info-box">
      <summary>Branch-specific environment</summary>
      <p>
        Bind an existing environment to the current local branch in this INTEND project. Only its ID
        is stored outside Git. No values or credentials copied. Branch switches never silently
        change your active environment; refresh and explicitly apply. Request-specific bindings
        still override workspace selection.
      </p>
      <button disabled={busy} onClick={() => action('read')}>
        Refresh branch environment
      </button>
      {binding && (
        <>
          <p>
            Current branch: {binding.branch}. Bound environment:{' '}
            {workspace.environments.find((e) => e.id === binding.environmentId)?.name ||
              (binding.environmentId ? 'Missing environment' : 'None')}
            .
          </p>
          <label>
            Environment for current branch
            <select
              aria-label="Environment for current branch"
              value={pick}
              onChange={(e) => {
                setPick(e.target.value);
                setReview(false);
                setSnapshot(null);
              }}
            >
              <option value="">No binding</option>
              {workspace.environments.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <button disabled={busy} onClick={() => setReview(true)}>
            Review branch environment binding
          </button>
          {review && (
            <div role="group" aria-label="Review branch environment binding">
              <p>
                {pick ? 'Save binding' : 'Remove binding'} for {binding.branch}. This changes only
                the local project binding, not active selection or repository files.
              </p>
              <button disabled={busy} onClick={() => action('bind')}>
                Confirm branch environment binding
              </button>
              <button onClick={() => setReview(false)}>Cancel binding</button>
            </div>
          )}
          <button disabled={busy || !binding.available} onClick={() => action('resolve')}>
            Apply current branch environment
          </button>
        </>
      )}
      <h4>Load versioned environment values</h4>
      <p>
        Read one existing environment from the current branch HEAD workspace.json. Replaces that
        environment's ordinary values/name/color in the editor only. Current secret
        values/classification retained; no auto branch selection or request send. Ordinary values
        may be private. Snapshot changes require a separate reviewed collection commit. New
        environment identities require normal workspace import.
      </p>
      <button disabled={busy || !binding} onClick={snapshotReview}>
        Review current branch environment snapshot
      </button>
      {snapshot && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-label="Review branch environment snapshot"
        >
          <div className="modal" style={{ maxHeight: '90vh', overflow: 'auto' }}>
            <h2>Review versioned environment values</h2>
            <p>
              Branch {snapshot.branch}, exact HEAD {snapshot.head}. Replaces only existing
              environment {snapshot.environment.id}. Current secrets are not shown or overwritten.
              Ordinary rows absent from this snapshot will be removed;secret-only current rows
              retained. Active selection/request bindings unchanged. Save separately.
            </p>
            <p>
              Preserved current secret keys: {snapshot.preservedSecretKeys.join(', ') || 'none'}.
              Secret values blank in both previews.
            </p>
            <label>
              Current values to replace
              <textarea
                readOnly
                aria-label="Current environment before snapshot"
                style={{ width: '100%', minHeight: 150 }}
                value={JSON.stringify(snapshot.current, null, 2)}
              />
            </label>
            <label>Reviewed replacement values</label>
            <textarea
              aria-label="Versioned environment snapshot"
              readOnly
              style={{ width: '100%', minHeight: 260 }}
              value={JSON.stringify(snapshot.environment, null, 2)}
            />
            <button disabled={busy} onClick={snapshotApply}>
              Apply reviewed branch environment values
            </button>
            <button disabled={busy} onClick={() => setSnapshot(null)}>
              Cancel environment snapshot
            </button>
          </div>
        </div>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
