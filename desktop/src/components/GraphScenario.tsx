import { ScenarioCanvas } from './ScenarioCanvas';
import type { GraphResult } from '../lib/scenario-canvas';
import { ScenarioFormEditor } from './ScenarioForm';
import { useEffect, useRef, useState } from 'react';
import { command } from '../lib/bridge';
import type { Workspace } from '../types';
export function GraphScenario({
  workspace,
  embedded = false,
}: {
  workspace: Workspace;
  embedded?: boolean;
}) {
  const [definition, setDefinition] = useState(() =>
      JSON.stringify(
        {
          version: 1,
          name: 'Reusable scenario',
          entry: 'first',
          maxSteps: 20,
          nodes: [
            {
              id: 'first',
              requestId: workspace.requests[0]?.id || '',
              repeat: 1,
              retries: 0,
              delayMs: 0,
              onSuccess: '',
              onFailure: '',
              condition: { kind: 'always' },
            },
          ],
        },
        null,
        2,
      ),
    ),
    [review, setReview] = useState<{ ticket: string; [key: string]: unknown } | null>(null),
    [result, setResult] = useState<GraphResult | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const generation = useRef(0),
    reportGeneration = useRef(-1);
  useEffect(() => {
    generation.current++;
    setReview(null);
    setResult(null);
  }, [workspace, definition]);
  useEffect(() => {
    let live = true;
    const timer = setInterval(() => {
      if (!live) return;
      command<GraphResult>('workflow_poll')
        .then((r) => {
          if (live && reportGeneration.current === generation.current && r.state !== 'idle')
            setResult(r);
        })
        .catch(() => {});
    }, 500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const [library, setLibrary] = useState<{
      revision: string;
      entries: { id: string; name: string }[];
    } | null>(null),
    [libraryId, setLibraryId] = useState('');
  const active = result?.state === 'running';
  async function action(kind: string) {
    const g = generation.current;
    setBusy(true);
    try {
      const scenario = kind === 'load' ? null : JSON.parse(definition);
      if (kind === 'save') {
        await command('workflow_save', { scenario });
        setNotice('Definition saved locally; saving does not send requests.');
      } else if (kind === 'load') {
        const r = await command<{ found: boolean; scenario?: unknown }>('workflow_load');
        if (g === generation.current && r.found) {
          setDefinition(JSON.stringify(r.scenario, null, 2));
          setNotice('Saved definition loaded for review only.');
        }
      } else if (kind === 'prepare') {
        const r = await command<{ ticket: string; [key: string]: unknown }>('workflow_prepare', {
          scenario,
          workspace,
        });
        if (g === generation.current) setReview(r);
      } else if (review) {
        const r = await command<GraphResult>('workflow_start', {
          ticket: review.ticket,
          scenario,
          workspace,
        });
        if (g === generation.current) {
          reportGeneration.current = g;
          setResult(r);
          setReview(null);
          setNotice('Reviewed graph started. Attempts and outcomes are reported above.');
        }
      }
    } catch (e) {
      setReview(null);
      setNotice(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function libraryAction(kind: string) {
    const g = generation.current;
    setBusy(true);
    try {
      if (kind === 'list') {
        const r = await command<{ revision: string; entries: { id: string; name: string }[] }>(
          'workflow_library_list',
        );
        if (g === generation.current) {
          setLibrary(r);
          setLibraryId('');
          setNotice('Library refreshed;no definition loaded or request sent.');
        }
      } else {
        if (!library) throw Error('Refresh library first');
        if (
          kind === 'delete' &&
          !window.confirm(
            'Delete only the selected saved scenario definition? Current editor and requests stay unchanged. Nothing sent.',
          )
        )
          return;
        if (
          kind === 'save' &&
          libraryId &&
          !window.confirm(
            'Replace only this selected library definition with the current JSON? No request sent.',
          )
        )
          return;
        const r = await command<{
          revision: string;
          entries: { id: string; name: string }[];
          selectedId?: string;
          scenario?: unknown;
        }>('workflow_library_' + kind, {
          id: libraryId,
          revision: library.revision,
          ...(kind === 'save' ? { scenario: JSON.parse(definition) } : {}),
        });
        if (g !== generation.current) return;
        setReview(null);
        if (kind === 'load') {
          setDefinition(JSON.stringify(r.scenario, null, 2));
          setNotice(
            'Library definition loaded for review only. Request IDs resolve fresh;no execution.',
          );
        } else {
          setLibrary(r);
          setLibraryId(r.selectedId || '');
          setNotice(
            kind === 'delete'
              ? 'Saved library entry deleted;editor unchanged.'
              : 'Scenario stored in project library;no request sent.',
          );
        }
      }
    } catch (e) {
      setNotice(String(e));
      setLibrary(null);
      setLibraryId('');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className={'graph-scenario info-box' + (embedded ? ' embedded-workflow' : '')}
      open={embedded || undefined}
    >
      <summary
        onClick={(e) => {
          if (embedded) e.preventDefault();
        }}
      >
        Workflow editor
      </summary>
      <p>
        Connect request steps, inspect inputs and review the full run before starting. Editing and
        saving never send requests.
      </p>
      <details className="workflow-limits">
        <summary>Execution limits and supported requests</summary>
        <p>
          Build a workflow and inspect its steps. Editing never sends requests. Review every
          destination and payload before starting. Serial success/failure edges,previous-result
          conditions,repeats and explicit HTTP GET/HEAD retries. Cycles stop at total attempt/visit
          bounds and5minute deadline. Every reached request can have effects/costs;review all
          destinations and bodies before starting. Captures use existing request JSON-Pointer
          capture rows and template references,private to this run. Request URLs must be
          literal;cookies/clientcerts/auth extensions unsupported.
        </p>
      </details>
      <div className="workflow-run-actions">
        <button disabled={busy || active} onClick={() => action('save')}>
          Save graph definition locally
        </button>
        <button disabled={busy || active} onClick={() => action('load')}>
          Load saved graph definition
        </button>
        <button disabled={busy || active} onClick={() => action('prepare')}>
          Review graph execution
        </button>
        <button
          disabled={!active}
          onClick={async () => {
            await command('workflow_cancel');
            setNotice('Cancellation requested. Already sent requests cannot be undone.');
          }}
        >
          Stop graph execution
        </button>
      </div>
      <ScenarioCanvas
        text={definition}
        onChange={setDefinition}
        workspace={workspace}
        disabled={busy || !!active}
        result={result}
      />
      <details className="workflow-definition-options">
        <summary>Definition, saved scenarios and run controls</summary>
        <ScenarioFormEditor
          text={definition}
          onChange={setDefinition}
          workspace={workspace}
          disabled={busy || !!active}
        />
        <label>
          Reusable graph definition
          <textarea
            aria-label="Reusable graph definition"
            disabled={busy || active}
            style={{ width: '100%', minHeight: 260 }}
            value={definition}
            onChange={(e) => setDefinition(e.target.value)}
          />
        </label>
        <p>
          Legacy nodes:id,requestId,repeat1..20,retries0..3,delayMs0..10000,onSuccess/onFailure
          nodeID or empty end,condition kind always/previous-passed/previous-failed/previous-status
          (with status). maxSteps1..500 counts all actual attempts. Condition-false follows failure
          edge. Outcome passes only complete2xx/3xx with all assertions passed;redirects still not
          followed. No response values in run metadata. Typed version2 adds standalone
          assert/if,predicate-bounded GET poll,explicit response bindings and stop outcomes. Backend
          checks branch source availability at runtime.
        </p>
        <section className="scenario-library">
          <h3>Project scenario library</h3>
          <p>
            Up to20definitions,64KB each/512KB total. Stores names,request IDs,edges and conditions
            only,not bodies or credentials. Load is review only;execution always needs a fresh
            destination/payload review. Current editor is not changed by deletion. Existing single
            saved slot remains separate.
          </p>
          <button disabled={busy || active} onClick={() => libraryAction('list')}>
            Refresh scenario library
          </button>
          {library && (
            <>
              <label>
                Saved scenario
                <select
                  aria-label="Saved scenario library"
                  value={libraryId}
                  disabled={busy || active}
                  onChange={(e) => setLibraryId(e.target.value)}
                >
                  <option value="">New library entry</option>
                  {library.entries.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.id.slice(0, 8)})
                    </option>
                  ))}
                </select>
              </label>
              <button disabled={busy || active} onClick={() => libraryAction('save')}>
                {libraryId ? 'Replace selected library scenario' : 'Save new library scenario'}
              </button>
              <button disabled={busy || active || !libraryId} onClick={() => libraryAction('load')}>
                Load selected library scenario
              </button>
              <button
                disabled={busy || active || !libraryId}
                onClick={() => libraryAction('delete')}
              >
                Delete selected library scenario
              </button>
            </>
          )}
        </section>
      </details>
      {result && (
        <>
          <p>
            Graph state: {result.state}. Attempts: {result.attempts}. {result.error}
          </p>
          <pre
            aria-label="Graph execution report"
            style={{ maxHeight: 260, overflow: 'auto', whiteSpace: 'pre-wrap' }}
          >
            {JSON.stringify(result, null, 2)}
          </pre>
          <button
            disabled={active}
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }),
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = 'intend-graph-report.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            Download graph metadata report
          </button>
        </>
      )}
      {review && (
        <div className="modal-backdrop" role="dialog" aria-label="Review graph execution">
          <div className="modal" style={{ maxHeight: '90vh', overflow: 'auto' }}>
            <h2>Review graph execution</h2>
            <p>
              Complete local request bodies/ordinary values below may be private. Session
              credentials are hidden but may be used for these destinations. No request sent before
              confirmation. Generated/captured values in later bodies/headers/query rows are runtime
              data;configured destination cannot change. No real-model call. Effects and server
              charges remain yours to approve.
            </p>
            <p aria-label="Graph execution send limit">
              Maximum sends: {String(review.maximumSends)}. At most 500 node visits, five minutes.
              Retries/repeats included in this send limit.
            </p>
            <section aria-label="Graph destination and payload review">
              {(
                review.nodeDestinations as {
                  node: string;
                  destination: string;
                  method: string;
                  environment: unknown;
                }[]
              ).map((d) => (
                <article key={d.node}>
                  <h3>
                    {d.node}: {d.method} {d.destination}
                  </h3>
                  <p>
                    Session credentials may be used here. Scheme/authority/path are literal and
                    frozen. Query values are percent-encoded; no redirects followed.
                  </p>
                  <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'auto' }}>
                    Effective environment: {JSON.stringify(d.environment, null, 2)}
                  </pre>
                  <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto' }}>
                    Request payload/configuration:{' '}
                    {JSON.stringify(
                      (review.workspace as Workspace).requests.find(
                        (r) =>
                          r.id ===
                          (
                            review.scenario as { nodes: { id: string; requestId: string }[] }
                          ).nodes.find((n) => n.id === d.node)?.requestId,
                      ),
                      null,
                      2,
                    )}
                  </pre>
                </article>
              ))}
            </section>
            <textarea
              aria-label="Exact graph execution review"
              readOnly
              style={{ width: '100%', minHeight: 360 }}
              value={JSON.stringify(review, null, 2)}
            />
            <button disabled={busy} onClick={() => action('start')}>
              Start reviewed graph
            </button>
            <button disabled={busy} onClick={() => setReview(null)}>
              Cancel graph review
            </button>
          </div>
        </div>
      )}
      <p role="status">{notice}</p>
    </details>
  );
}
