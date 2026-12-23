import { useState } from 'react';
import type { Run } from '../types';
import type { HistoryEntry } from '../lib/run-history';
import { ResponseCompare } from './ResponseCompare';
type Comparison = {
  beforeId: string;
  afterId: string;
  summary: unknown;
  requireMatchingConfiguration: boolean;
  requestId: string;
};
export function HistoryWorkspace({
  history,
  run,
  onOpenRequest,
  onCompare,
}: {
  history: HistoryEntry[];
  run: Run | null;
  onOpenRequest: () => void;
  onCompare: (x: Comparison) => void;
}) {
  const [format, setFormat] = useState<'pretty' | 'raw'>('pretty');
  const body = run?.body || run?.events?.join('\n') || '';
  let display = body;
  if (format === 'pretty' && body.length <= 262144) {
    try {
      display = JSON.stringify(JSON.parse(body), null, 2);
    } catch {}
  }
  const entry = history.find((r) => r.id === run?.id);
  return (
    <section className="history-workspace" aria-label="Execution history workspace">
      <header className="history-page-heading">
        <div>
          <h2>History</h2>
          <p>Inspect a previous response without sending the request again.</p>
        </div>
        <ResponseCompare history={history} onContext={onCompare} />
      </header>
      <details className="history-retention">
        <summary>How session history is kept</summary>
        <p>
          Up to 100 executions, grouped by local date. No response or history is saved to disk. Old
          responses expire at 100 runs or the 8 MB completed-response budget. Current request
          settings may differ from the selected run. Historical responses are excluded from AI
          context unless separately reviewed.
        </p>
      </details>
      {run ? (
        <>
          <div className="history-selected-heading">
            <div>
              <h3>{entry?.name || run.requestName || 'Retained execution'}</h3>
              <p>
                {entry ? new Date(entry.startedAt).toLocaleString() : 'Retained session response'}
              </p>
            </div>
            <button onClick={onOpenRequest}>Open current request</button>
          </div>
          <div className="history-facts">
            <div>
              <span>Status</span>
              <strong>{run.status || run.state}</strong>
            </div>
            <div>
              <span>Duration</span>
              <strong>{run.elapsedMs} ms</strong>
            </div>
            <div>
              <span>Response size</span>
              <strong>{run.bytes} bytes</strong>
            </div>
            <div>
              <span>Tests</span>
              <strong>
                {run.tests.filter((t) => t.passed).length}/{run.tests.length} passed
              </strong>
            </div>
          </div>
          {run.error && (
            <p role="status" className="bad">
              {run.error}
            </p>
          )}
          <section className="history-response">
            <h3>Retained response</h3>
            <p className="muted">
              Exact session run, not a new send. No current-request changes were applied to this
              response.
            </p>
            <label className="history-format">
              Response display
              <select
                aria-label="Historical response display"
                value={format}
                onChange={(e) => setFormat(e.target.value as 'pretty' | 'raw')}
              >
                <option value="pretty">Formatted JSON when available</option>
                <option value="raw">Exact retained text</option>
              </select>
            </label>
            <pre className="history-response-body" tabIndex={0}>
              {display || 'No response body retained.'}
            </pre>
          </section>
          <details className="history-headers">
            <summary>Response headers and test results</summary>
            <pre>{JSON.stringify({ headers: run.headers, tests: run.tests }, null, 2)}</pre>
          </details>
        </>
      ) : (
        <div className="history-empty">
          <h3>{history.length ? 'Choose an execution' : 'No executions yet'}</h3>
          <p>
            {history.length
              ? 'Select a run from the list to inspect its retained response. Comparison uses two exact completed runs.'
              : 'Requests you send during this session appear here. Opening History never sends a request.'}
          </p>
        </div>
      )}
    </section>
  );
}
