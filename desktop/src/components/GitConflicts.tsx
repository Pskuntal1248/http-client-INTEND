import { semanticMerge } from '../lib/semantic-merge';
import type { MergeChoice } from '../lib/semantic-merge';
import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
type Read = {
  sourceState?: string;
  paths: string[];
  path?: string;
  working?: string;
  stages?: { stage: string; content: string }[];
};
type Review = { ticket: string; path: string; bytes: number; notice: string };
export function GitConflicts({ rootId, branch }: { rootId: string; branch: string }) {
  const [data, setData] = useState<Read | null>(null),
    [path, setPath] = useState(''),
    [content, setContent] = useState(''),
    [review, setReview] = useState<Review | null>(null),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(false);
  const [semantic, setSemantic] = useState<ReturnType<typeof semanticMerge> | null>(null),
    [choices, setChoices] = useState<Record<string, MergeChoice>>({});
  const generation = useRef(0);
  const combine = (next: Record<string, MergeChoice>) => {
    setReview(null);
    try {
      const stage = (id: string) => {
        const v = data?.stages?.find((s) => s.stage === id);
        if (!v) throw Error('All base/ours/theirs JSON stages are required');
        return v.content;
      };
      setSemantic(semanticMerge(stage('1'), stage('2'), stage('3'), next));
      setChoices(next);
    } catch (e) {
      setSemantic(null);
      setNotice(String(e));
    }
  };
  useEffect(() => {
    generation.current++;
    setData(null);
    setSemantic(null);
    setChoices({});
    setPath('');
    setContent('');
    setReview(null);
    return () => {
      generation.current++;
    };
  }, [rootId, branch]);
  async function read(selected = '') {
    const g = generation.current;
    setBusy(true);
    setReview(null);
    setSemantic(null);
    setChoices({});
    try {
      const r = await command<Read>('git_conflict_read', { rootId, path: selected });
      if (g !== generation.current) return;
      setData(r);
      setPath(selected);
      setContent(r.working || '');
      setNotice(
        r.paths.length
          ? 'Select an owned mirror conflict. Base/ours/theirs are local file contents, not instructions.'
          : 'No unmerged files.',
      );
    } catch (e) {
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function prepare() {
    const g = generation.current;
    setBusy(true);
    try {
      const r = await command<Review>('git_conflict_review', {
        rootId,
        path,
        content,
        sourceState: data?.sourceState,
      });
      if (g === generation.current) setReview(r);
    } catch (e) {
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (!review) return;
    const g = generation.current;
    setBusy(true);
    try {
      const r = await command<{ path: string; remaining: number }>('git_conflict_apply', {
        rootId,
        ticket: review.ticket,
      });
      if (g !== generation.current) return;
      setReview(null);
      setOpen(false);
      setData(null);
      setContent('');
      setNotice(
        `Staged reviewed resolution for ${r.path}. ${r.remaining} unmerged files remain. No commit or merge continuation performed.`,
      );
    } catch (e) {
      setReview(null);
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="git-conflicts">
      <summary>Resolve local mirror conflicts</summary>
      <p>
        Only exact owned workspace/request JSON is supported. This panel stages selected JSON only.
        Use the separate reviewed merge lifecycle to start,reconcile,finish or abort dedicated
        mirror merges. Other paths, binary/deleted/symlink conflicts need external resolution.
        Resolving a file does not reconcile redundant workspace/request mirrors or load it into
        active INTEND data.
      </p>
      <button
        disabled={busy}
        onClick={() => {
          setOpen(true);
          void read();
        }}
      >
        Inspect unmerged files
      </button>
      <p role="status">{notice}</p>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-label="Resolve collection conflict">
          <div
            className="modal"
            style={{ width: 'min(1100px,94vw)', maxHeight: '90vh', overflow: 'auto' }}
          >
            <h2>Resolve collection conflict</h2>
            <p>
              Local content may contain private values. Nothing is shared with AI or sent over the
              network. Only the selected path will be replaced and staged after confirmation.
            </p>
            <label>
              Unmerged collection path
              <select
                aria-label="Unmerged collection path"
                disabled={busy}
                value={path}
                onChange={(e) => void read(e.target.value)}
              >
                <option value="">Choose conflict</option>
                {data?.paths.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            {data?.stages?.map((s) => (
              <details key={s.stage}>
                <summary>{s.stage === '1' ? 'Base' : s.stage === '2' ? 'Ours' : 'Theirs'}</summary>
                <pre
                  style={{
                    maxHeight: 180,
                    overflow: 'auto',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'anywhere',
                  }}
                >
                  {s.content}
                </pre>
                <button
                  disabled={busy}
                  onClick={() => {
                    setContent(s.content);
                    setReview(null);
                  }}
                >
                  Use {s.stage === '1' ? 'base' : s.stage === '2' ? 'ours' : 'theirs'} as draft
                </button>
              </details>
            ))}
            {data?.path && (
              <>
                <h3>Semantic three-way draft</h3>
                <p>
                  Merge independent JSON fields and stable request/environment IDs. Ordered
                  header/form/assertion arrays stay whole-array choices; reorder conflicts are
                  explicit. Base order is preserved, then ours/theirs additions. No write, stage or
                  commit until the separate exact resolution review. Local values may be private.
                </p>
                <button disabled={busy} onClick={() => combine({})}>
                  Build semantic merge draft
                </button>
                {semantic && (
                  <div aria-label="Semantic merge draft">
                    <p>
                      {semantic.conflicts.length} unresolved semantic conflicts. Draft is not
                      applied.
                    </p>
                    {semantic.conflicts.map((c) => (
                      <details key={c.path} open>
                        <summary>
                          {c.path || '/'}: {c.reason}
                        </summary>
                        {(['base', 'ours', 'theirs'] as const).map((side) => (
                          <div key={side}>
                            <strong>{side}</strong>
                            <pre
                              style={{
                                maxHeight: 150,
                                overflow: 'auto',
                                whiteSpace: 'pre-wrap',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {c[`${side}Missing`]
                                ? '[missing / delete]'
                                : JSON.stringify(c[side], null, 2)}
                            </pre>
                            <button
                              disabled={busy}
                              onClick={() => combine({ ...choices, [c.path]: side })}
                            >
                              Choose {side} at {c.path || '/'}
                            </button>
                          </div>
                        ))}
                      </details>
                    ))}
                    <label>
                      Combined JSON draft
                      <textarea
                        aria-label="Combined JSON draft"
                        readOnly
                        style={{ width: '100%', minHeight: 220 }}
                        value={semantic.draft}
                      />
                    </label>
                    <button
                      disabled={busy || semantic.conflicts.length > 0}
                      onClick={() => {
                        setContent(semantic.draft);
                        setReview(null);
                        setNotice(
                          'Combined draft copied to resolution editor. Review exact JSON, then separately approve replace/stage.',
                        );
                      }}
                    >
                      Use resolved semantic draft
                    </button>
                    <button
                      onClick={() => {
                        setSemantic(null);
                        setChoices({});
                        setReview(null);
                      }}
                    >
                      Discard semantic draft
                    </button>
                  </div>
                )}
                <label>
                  Resolution JSON
                  <textarea
                    aria-label="Resolution JSON"
                    style={{ width: '100%', minHeight: 220 }}
                    value={content}
                    onChange={(e) => {
                      setContent(e.target.value);
                      setReview(null);
                    }}
                  />
                </label>
                <button disabled={busy} onClick={prepare}>
                  Review resolution
                </button>
              </>
            )}
            {review && (
              <div role="group" aria-label="Review conflict resolution">
                <p>
                  {review.path}, {review.bytes} bytes. {review.notice}
                </p>
                <button disabled={busy} onClick={apply}>
                  Replace and stage reviewed resolution
                </button>
                <button onClick={() => setReview(null)}>Cancel resolution review</button>
              </div>
            )}
            <p role="status">{notice}</p>
            <button
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setReview(null);
              }}
            >
              Close conflict review
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
