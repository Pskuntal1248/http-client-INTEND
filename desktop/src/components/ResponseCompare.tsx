import { createPortal } from 'react-dom';
import { useState, useRef, useEffect, useId } from 'react';
import { command } from '../lib/bridge';
import type { HistoryEntry } from '../lib/run-history';
export function ResponseCompare({
  history,
  onContext,
}: {
  history: HistoryEntry[];
  onContext: (x: {
    beforeId: string;
    afterId: string;
    summary: unknown;
    requireMatchingConfiguration: boolean;
    requestId: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(''),
    [strict, setStrict] = useState(false),
    [before, setBefore] = useState(''),
    [after, setAfter] = useState(''),
    [result, setResult] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    rev = useRef(0),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      rev.current++;
    };
  }, []);
  const options = history.filter((r) => r.state === 'complete');
  const compareHintId = useId();
  const canCompare = options.length >= 2;
  return (
    <>
      <div className="history-compare-action">
        <button
          disabled={!canCompare}
          aria-describedby={!canCompare ? compareHintId : undefined}
          onClick={() => setOpen(true)}
        >
          Compare retained responses
        </button>
        {!canCompare && <p id={compareHintId}>Complete two requests to compare their responses.</p>}
      </div>
      {open &&
        createPortal(
          <div className="modal-backdrop">
            <section
              className="modal folder-variable-editor"
              role="dialog"
              aria-modal="true"
              aria-label="Compare retained responses"
            >
              <div className="modal-title">
                <h3>Compare retained responses</h3>
                <button
                  onClick={() => {
                    rev.current++;
                    setOpen(false);
                    setResult('');
                  }}
                >
                  Close comparison
                </button>
              </div>
              <p>
                Compare two completed HTTP or GraphQL responses from this session. The comparison
                shows changes to JSON structure, header names, and status. Each response body can be
                up to 256 KiB.
              </p>
              <details>
                <summary>Comparison limits</summary>
                <p>
                  Comparisons omit response values and bodies. JSON paths and header names can be
                  private. Pin a baseline to require matching execution configuration. Matching
                  settings do not guarantee identical cookies, server state, or network traffic.
                </p>
              </details>
              {(['Before', 'After'] as const).map((label) => (
                <label key={label}>
                  {label} exact run
                  <select
                    aria-label={label + ' response run'}
                    value={label === 'Before' ? before : after}
                    disabled={busy}
                    onChange={(e) => {
                      rev.current++;
                      setResult('');
                      (label === 'Before' ? setBefore : setAfter)(e.target.value);
                      if (label === 'Before') setPinned('');
                    }}
                  >
                    <option value="">Choose run</option>
                    {options.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.status} · {r.id}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                disabled={busy || !before}
                onClick={() => {
                  setPinned(before);
                  setStrict(true);
                  setResult('');
                  setNotice(
                    'Baseline pinned by exact retained run ID. Matching configuration required. No request sent.',
                  );
                }}
              >
                Pin selected before run
              </button>
              {pinned && <p>Pinned baseline: {pinned}. It may expire with session history.</p>}
              <label>
                <input
                  aria-label="Require matching execution configuration"
                  type="checkbox"
                  checked={strict}
                  disabled={busy}
                  onChange={(e) => {
                    rev.current++;
                    setStrict(e.target.checked);
                    setResult('');
                  }}
                />
                Require matching execution configuration
              </label>
              <button
                disabled={busy || !before || !after || before === after}
                onClick={async () => {
                  const version = ++rev.current;
                  setBusy(true);
                  setResult('');
                  try {
                    const r = await command('compare_retained_responses', {
                      beforeId: before,
                      afterId: after,
                      requireMatchingConfiguration: strict,
                    });
                    if (alive.current && version === rev.current)
                      setResult(JSON.stringify(r, null, 2));
                  } catch (error) {
                    if (alive.current) setNotice(String(error));
                  } finally {
                    if (alive.current) setBusy(false);
                  }
                }}
              >
                Compare exact runs offline
              </button>
              {result && (
                <>
                  <label>
                    Comparison review
                    <textarea
                      aria-label="Retained response comparison"
                      value={result}
                      onChange={(e) => setResult(e.target.value)}
                    />
                  </label>
                  <button
                    onClick={() => {
                      try {
                        const summary = JSON.parse(result),
                          a = options.find((r) => r.id === before),
                          b = options.find((r) => r.id === after);
                        if (!a || !b || a.requestId !== b.requestId)
                          throw Error('Choose two runs of the same request for Assistant context');
                        onContext({
                          beforeId: before,
                          afterId: after,
                          summary,
                          requireMatchingConfiguration: strict,
                          requestId: a.requestId,
                        });
                        setOpen(false);
                      } catch (error) {
                        setNotice(String(error));
                      }
                    }}
                  >
                    Prepare comparison for Assistant review
                  </button>
                  <button
                    onClick={() => {
                      try {
                        JSON.parse(result);
                        const url = URL.createObjectURL(
                            new Blob([result], { type: 'application/json' }),
                          ),
                          a = document.createElement('a');
                        a.href = url;
                        a.download = 'intend-response-comparison.json';
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 1000);
                      } catch {
                        setNotice('Valid reviewed JSON required');
                      }
                    }}
                  >
                    Download reviewed response comparison
                  </button>
                </>
              )}
              <p role="status">{notice}</p>
            </section>
          </div>,
          document.body,
        )}
    </>
  );
}
