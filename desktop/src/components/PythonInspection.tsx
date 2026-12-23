import { useState, useEffect, useRef } from 'react';
import { command } from '../lib/bridge';
import type { ApiRequest, Run } from '../types';
export function PythonInspection({ request, run }: { request: ApiRequest; run?: Run }) {
  const [report, setReport] = useState(''),
    [busy, setBusy] = useState(false),
    generation = useRef(0);
  useEffect(() => {
    generation.current++;
    setReport('');
  }, [request, run?.id]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  return (
    <details className="lint-card">
      <summary>Local Python API inspection</summary>
      <p>
        Explicit offline request checks and observed response type/path suggestions. No
        model,network,source execution or editor changes. Request values/URL/auth secrets are not
        passed to Python;enabled header names and flags only. Optional matching current nonstream
        response body up to256KB is inspected locally. Report omits values but property paths may be
        private. Not a server contract or causal diagnosis.
      </p>
      <button
        disabled={busy}
        onClick={async () => {
          const g = ++generation.current;
          setBusy(true);
          setReport('');
          try {
            const r = await command('inspect_api_with_python', { request, runId: run?.id || '' });
            if (g === generation.current) setReport(JSON.stringify(r, null, 2));
          } catch (e) {
            if (g === generation.current) setReport(String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Inspect API locally with Python
      </button>
      {report && (
        <label>
          Local Python API report
          <textarea aria-label="Local Python API report" readOnly value={report} />
        </label>
      )}
    </details>
  );
}
